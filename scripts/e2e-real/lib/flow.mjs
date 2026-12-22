// @ts-check
/**
 * The round trip itself (T-073 step 3), through the API's real routes:
 * create a two-step test sequence, enrol TEST_PROSPECT_EMAIL (the enrolment
 * creates the contact), read step 1 in the prospect's Gmail, reply as the
 * prospect, then wait for the API to show the reply in the thread labelled
 * interested, the enrolment stopped before step 2 and a draft ready; approve
 * it and find it in the prospect's Gmail thread. Each stage waits at most
 * E2E_WAIT_MINUTES and stops the run when it fails.
 */
import { BRAND } from "@ce/brand";
import { maskEmail } from "@ce/core/masking";
import { deliveryChecks, sendReply, waitForAnswer, waitForStepOne } from "./flow-gmail.mjs";
import { stage, waitFor } from "./stage.mjs";
import { seconds } from "./wait.mjs";

/** Stop reasons that mean the reply stopped the enrolment (stop_company or stop_contact). */
const REPLY_STOPS = ["replied", "company_replied"];

/** @typedef {import("./stage.mjs").FlowContext} FlowContext */

/** @param {{ outcome: string, waitedMs: number }} result */
const after = (result) =>
  result.outcome === "timed_out"
    ? `still waiting after ${seconds(result.waitedMs)}`
    : `after ${seconds(result.waitedMs)}`;

/** @param {FlowContext} ctx */
export async function runFlow(ctx) {
  const { client } = ctx.api;
  const { config, mailbox, runId, subject } = ctx;

  const sequence = await stage(
    ctx,
    { id: "flow.sequence", label: "Two-step test sequence created" },
    async () => {
      const created = await client.call("createSequence", {
        body: {
          name: `Round trip ${runId}`,
          steps: [
            {
              delayDays: 0,
              subject,
              body: `Hi {{first_name}},\n\nThis is an automated round-trip check of ${BRAND.name} staging (run ${runId}). It needs nothing from you.\n`,
            },
            {
              delayDays: 1,
              subject: null,
              body: `A follow-up for run ${runId}. It must never be sent.\n`,
            },
          ],
        },
      });
      ctx.report.note("sequence", created.id);
      return {
        ok: created.steps.length === 2,
        detail: `${created.id}, version ${created.version}`,
        value: created,
      };
    },
  );
  if (sequence === null) return;

  const enrolment = await stage(
    ctx,
    { id: "flow.enrol", label: "The prospect is enrolled" },
    async () => {
      const created = await client.call("enrolContact", {
        path: { id: sequence.id },
        body: {
          email: config.prospectEmail,
          name: "Round Trip Prospect",
          mailboxId: mailbox.id,
          timeZone: "UTC",
          values: { data: { first_name: "Prospect" } },
        },
      });
      ctx.report.note("enrolment", created.id);
      return {
        ok: created.status === "active",
        detail: `${created.id} for ${maskEmail(created.email)}`,
        value: created,
      };
    },
  );
  if (enrolment === null) return;

  /** @returns {Promise<import("@ce/client/http").OperationOutput<"listEnrollments">["items"][number] | undefined>} */
  const readEnrolment = async () => {
    const page = await client.call("listEnrollments", { path: { id: sequence.id } });
    return page.items.find((item) => item.id === enrolment.id);
  };

  const sent = await stage(
    ctx,
    { id: "flow.step_one_sent", label: "Step 1 sent by the sequence engine" },
    async () => {
      const result = await waitFor(ctx, readEnrolment, (item) =>
        item === undefined
          ? "waiting"
          : item.stepsSent >= 1
            ? "done"
            : item.status === "active"
              ? "waiting"
              : "failed",
      );
      const item = result.value;
      return {
        ok: result.outcome === "done",
        detail:
          item === undefined
            ? `enrolment not listed, ${after(result)}`
            : `${item.status}${item.stopReason ? ` (${item.stopReason})` : ""}, ${item.stepsSent} sent, ${after(result)}`,
        value: item,
      };
    },
  );
  if (sent === null) return;

  const stepOne = await waitForStepOne(ctx);
  if (stepOne === null) return;
  deliveryChecks(ctx, stepOne);

  const reply = await sendReply(ctx, stepOne);
  if (reply === null) return;

  const thread = await stage(
    ctx,
    { id: "flow.reply_in_thread", label: "The reply is stored in the step's thread (AC-F025-2)" },
    async () => {
      const result = await waitFor(
        ctx,
        async () => {
          const page = await client.call("listThreads", { query: { mailboxId: mailbox.id } });
          const found = page.items.find((item) => item.subject.includes(runId));
          return found === undefined
            ? null
            : await client.call("getThread", { path: { id: found.id } });
        },
        (view) =>
          view !== null &&
          view.messages.some((m) => m.direction === "outbound") &&
          view.messages.some(
            (m) => m.direction === "inbound" && m.from.toLowerCase().includes(config.prospectEmail),
          )
            ? "done"
            : "waiting",
      );
      const view = result.value ?? null;
      if (view !== null) ctx.report.note("thread", view.thread.id);
      return {
        ok: result.outcome === "done",
        detail:
          view === null
            ? `no thread for the run, ${after(result)}`
            : `${view.thread.id}, ${view.messages.length} messages, ${after(result)}`,
        value: view,
      };
    },
  );
  if (thread === null) return;
  const threadId = thread.thread.id;

  const triaged = await stage(
    ctx,
    { id: "flow.triage", label: "Triage labelled the reply interested" },
    async () => {
      const result = await waitFor(
        ctx,
        () => client.call("getThread", { path: { id: threadId } }),
        (view) =>
          view.triage === null ? "waiting" : view.triage.status === "completed" ? "done" : "failed",
      );
      const triage = result.value?.triage ?? null;
      return {
        ok: result.outcome === "done" && triage?.intent === "interested",
        detail:
          triage === null
            ? `not triaged, ${after(result)}`
            : `${triage.status}, ${triage.intent ?? "no intent"} (${triage.source ?? "?"}, confidence ${triage.confidence ?? "?"})${triage.reviewReason ? `, ${triage.reviewReason}` : ""}`,
        value: triage,
      };
    },
  );
  if (triaged === null) return;

  await stage(
    ctx,
    { id: "flow.step_two_cancelled", label: "The enrolment stopped before step 2 (AC-F032-3)" },
    async () => {
      // Paused (for the reply, a moment) comes before stopped: only an ended enrolment is done.
      const result = await waitFor(ctx, readEnrolment, (item) =>
        item === undefined || item.status === "active" || item.status === "paused"
          ? "waiting"
          : "done",
      );
      const item = result.value;
      const ok =
        item !== undefined &&
        item.status === "stopped" &&
        REPLY_STOPS.includes(item.stopReason ?? "") &&
        item.stepsSent === 1;
      return {
        ok,
        detail:
          item === undefined
            ? "enrolment not listed"
            : `${item.status}${item.stopReason ? ` (${item.stopReason})` : ""}, ${item.stepsSent} of 2 steps sent, ${after(result)}`,
        value: item,
      };
    },
  );

  const draft = await stage(
    ctx,
    { id: "flow.draft", label: "A reply draft is ready for approval" },
    async () => {
      const result = await waitFor(
        ctx,
        async () => (await client.call("getThreadDraft", { query: { threadId } })).draft,
        (found) =>
          found === null || found.status === "drafting"
            ? "waiting"
            : found.status === "needs_approval"
              ? "done"
              : "failed",
      );
      const found = result.value ?? null;
      if (found !== null) ctx.report.note("draft", found.id);
      return {
        ok: result.outcome === "done" && found !== null && found.canApprove,
        detail:
          found === null
            ? `no draft, ${after(result)}`
            : `${found.id} ${found.status}${found.statusReason ? ` (${found.statusReason})` : ""}, version ${found.version}`,
        value: found,
      };
    },
  );
  if (draft === null) return;

  const approved = await stage(
    ctx,
    { id: "flow.approved_sent", label: "The approved draft was sent" },
    async () => {
      await client.call("approveDraft", {
        path: { id: draft.id },
        body: { version: draft.version },
      });
      const result = await waitFor(
        ctx,
        async () => (await client.call("getDraft", { path: { id: draft.id } })).draft,
        (found) => {
          const state = found?.approval?.state;
          if (state === "sent") return "done";
          return state === "pending" || state === "released" ? "waiting" : "failed";
        },
      );
      const approval = result.value?.approval ?? null;
      return {
        ok: result.outcome === "done",
        detail:
          approval === null
            ? "no approval"
            : `${approval.state}${approval.outcomeCode ? ` (${approval.outcomeCode})` : ""}, ${after(result)}`,
        value: approval,
      };
    },
  );
  if (approved === null) return;

  await waitForAnswer(ctx, stepOne, reply);
}
