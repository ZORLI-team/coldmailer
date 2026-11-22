// T-039: SequenceWorkflow itself, run locally by the Workers runtime (no
// Cloudflare account): one instance per enrolment checks, sends, and waits
// for the enrolment's wake event with the step delay as the timeout. The
// fake clock, the fake mail servers and local D1 stand in for everything
// outside; no real mail host is reached.
import { asc, eq, outboxEvents } from "@ce/db";
import { newId, type Id } from "@ce/core/ids";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  enrolled,
  enrollmentNow,
  eventOf,
  handle,
  logger,
  moveToMonday,
  MS_PER_HOUR,
  provisionedWorkspace,
  recordingRuns,
  replyTo,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "../../features/sequences/fixtures/sequences.ts";
import { replyHolder, triageApplier } from "../../features/sequences/handlers.ts";
import { workflowRuns, type SequenceRunParams } from "../../features/sequences/runs.ts";
import { runtime } from "../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import { MS_PER_DAY } from "../../features/sequences/timing.ts";

useSend();

describe("SequenceWorkflow", () => {
  it("AC-F032-2 AC-F006-1 sends a step, waits for a reply with the step delay as timeout, and stops on it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId, undefined, {}, recordingRuns());
    const params: SequenceRunParams = {
      workspaceId,
      enrollmentId: row.id as Id<"enr">,
      baseUrl: "https://api.coldmailer.example",
      correlationId: newId("cor"),
    };

    await using instance = await introspectWorkflowInstance(env.SEQUENCE_WORKFLOW, row.id);
    await env.SEQUENCE_WORKFLOW.create({ id: row.id, params });
    expect(await instance.waitForStepResult({ name: "check 1" })).toEqual({
      done: false,
      waitMs: 0,
    });
    // The follow-up is three days away: the Workflow waits for a wake event that long.
    expect(await instance.waitForStepResult({ name: "check 2" })).toEqual({
      done: false,
      waitMs: 3 * MS_PER_DAY,
    });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);

    // The prospect replies: the handler holds the enrolment and wakes the Workflow.
    clock.advance(MS_PER_HOUR);
    const ids = await replyTo(row);
    const deps = {
      runtime: () => Promise.resolve(runtime()),
      runs: () => Promise.resolve(workflowRuns(env.SEQUENCE_WORKFLOW, logger)),
    };
    const event = (type: string, payload: Record<string, unknown>) =>
      eventOf(type, workspaceId, { ...ids, mailboxId: mailbox.mailboxId, ...payload });
    await handle(replyHolder(deps), event("message.received", { direction: "inbound" }));
    const held = await instance.waitForStepResult({ name: "check 3" });
    expect(held).toMatchObject({ done: false });
    expect(await enrollmentNow(row)).toMatchObject({ status: "paused", pauseReason: "reply" });

    // Triage says stop: the Workflow ends without the follow-up.
    await handle(
      triageApplier(deps),
      event("triage.completed", {
        contactId: null,
        companyId: null,
        intent: "objection",
        confidence: 0.9,
        source: "model",
        actions: ["stop_contact"],
        reply: "full",
        resumeOn: null,
        followUpOn: null,
      }),
    );
    await instance.waitForStatus("complete");
    expect(await instance.getOutput()).toEqual({ status: "stopped", checks: 4 });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    expect(await enrollmentNow(row)).toMatchObject({ status: "stopped", stopReason: "replied" });

    // AC-F006-1: the Workflow's send carries the correlation id it was started with.
    const sent = await db()
      .forWorkspace(workspaceId)
      .select(outboxEvents, {
        where: eq(outboxEvents.type, "message.sent"),
        orderBy: [asc(outboxEvents.occurredAt)],
      });
    expect(sent.map((each) => each.correlationId)).toEqual([params.correlationId]);
  });
});
