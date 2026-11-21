// @ts-check
/**
 * The stages of the round trip that happen in the prospect's Gmail: step 1
 * arriving, its delivery checks, the prospect's reply, and the approved
 * answer landing in the same Gmail thread.
 */
import { stage } from "./stage.mjs";
import { first, messageIds } from "./headers.mjs";
import {
  deliveryFacts,
  findAnswerInThread,
  findStepOne,
  interestedReply,
} from "./prospect-side.mjs";
import { seconds, waitUntil } from "./wait.mjs";

/** @typedef {import("./stage.mjs").FlowContext} FlowContext */
/** @typedef {import("./prospect-side.mjs").StepOne} StepOne */

/** @param {FlowContext} ctx */
export function waitForStepOne(ctx) {
  return stage(
    ctx,
    { id: "flow.step_one_received", label: "Step 1 reached the prospect's Gmail" },
    async () => {
      const result = await waitUntil({
        clock: ctx.clock,
        minutes: ctx.config.waitMinutes,
        read: () =>
          findStepOne(ctx.gmail, { sender: ctx.config.senderEmail, subject: ctx.subject }),
        settled: (found) => (found === null ? "waiting" : "done"),
      });
      const found = result.value ?? null;
      if (found !== null) ctx.report.note("prospect thread", found.threadId);
      return {
        ok: found !== null && found.messageId !== "",
        detail:
          found === null
            ? `not found after ${seconds(result.waitedMs)}`
            : `labels ${found.labelIds.join(", ") || "none"}, after ${seconds(result.waitedMs)}`,
        value: found,
      };
    },
  );
}

/**
 * Checks that do not stop the run: they are reported, and fail the result.
 * @param {FlowContext} ctx
 * @param {StepOne} step
 */
export function deliveryChecks(ctx, step) {
  const facts = deliveryFacts(step);
  /** @type {[string, string, boolean, string][]} */
  const rows = [
    [
      "delivery.inbox",
      "Step 1 landed in the inbox, not spam",
      facts.inInbox && !facts.inSpam,
      facts.inSpam ? "in spam" : facts.inInbox ? "inbox" : "not in the inbox",
    ],
    [
      "delivery.list_unsubscribe",
      "Step 1 carries one-click List-Unsubscribe",
      facts.listUnsubscribe && facts.oneClick,
      `List-Unsubscribe ${facts.listUnsubscribe ? "present" : "missing"}, one-click ${facts.oneClick ? "yes" : "no"}`,
    ],
    [
      "delivery.dkim_covers_unsubscribe",
      "DKIM signs List-Unsubscribe and List-Unsubscribe-Post",
      facts.dkimCoversListUnsubscribe,
      facts.dkimSigned ? "checked the DKIM-Signature h= tag" : "no DKIM-Signature",
    ],
    [
      "delivery.dkim_pass",
      "Gmail reports dkim=pass",
      facts.dkimPass,
      facts.dkimPass
        ? "Authentication-Results: dkim=pass"
        : "no dkim=pass in Authentication-Results",
    ],
  ];
  for (const [id, label, ok, detail] of rows)
    ctx.report[ok ? "pass" : "fail"]({ id, label, stage: "delivery", detail });
}

/**
 * @param {FlowContext} ctx
 * @param {StepOne} step
 * @returns {Promise<{ gmailId: string, messageId: string } | null>}
 */
export function sendReply(ctx, step) {
  return stage(
    ctx,
    { id: "flow.prospect_replied", label: "The prospect replied in step 1's Gmail thread" },
    async () => {
      const raw = interestedReply({
        prospect: ctx.config.prospectEmail,
        sender: ctx.config.senderEmail,
        step,
        runId: ctx.runId,
        date: new Date(ctx.clock.now()),
      });
      const sent = await ctx.gmail.send(raw, step.threadId);
      const stored = await ctx.gmail.message(sent.id);
      const messageId = first(stored.headers, "message-id");
      return {
        ok: sent.threadId === step.threadId && messageId !== "",
        detail:
          sent.threadId === step.threadId ? "same Gmail thread" : "Gmail put it in another thread",
        value: { gmailId: sent.id, messageId },
      };
    },
  );
}

/**
 * @param {FlowContext} ctx
 * @param {StepOne} step
 * @param {{ messageId: string }} reply
 */
export async function waitForAnswer(ctx, step, reply) {
  const answer = await stage(
    ctx,
    { id: "flow.answer_in_thread", label: "The approved reply landed in the same Gmail thread" },
    async () => {
      const result = await waitUntil({
        clock: ctx.clock,
        minutes: ctx.config.waitMinutes,
        read: () =>
          findAnswerInThread(ctx.gmail, {
            threadId: step.threadId,
            sender: ctx.config.senderEmail,
            replyMessageId: reply.messageId,
          }),
        settled: (found) => (found === null ? "waiting" : "done"),
      });
      const found = result.value ?? null;
      return {
        ok: found !== null && found.threadId === step.threadId,
        detail:
          found === null
            ? `not in the thread after ${seconds(result.waitedMs)}`
            : `after ${seconds(result.waitedMs)}`,
        value: found,
      };
    },
  );
  if (answer === null) return;
  await stage(
    ctx,
    {
      id: "delivery.message_id_kept",
      label: "Gmail kept the Message-ID the API set on step 1",
      stage: "delivery",
    },
    () => {
      // The API threads its reply on the Message-ID it stored for step 1; the
      // prospect sees the same id only if Gmail kept the one the API set (CR-043).
      const kept = answer.references.includes(step.messageId);
      return Promise.resolve({
        ok: kept,
        detail: kept
          ? "the reply's References name step 1 as the prospect received it"
          : `References: ${messageIds(answer.references.join(" ")).length} ids, none is step 1's`,
        value: kept,
      });
    },
  );
}
