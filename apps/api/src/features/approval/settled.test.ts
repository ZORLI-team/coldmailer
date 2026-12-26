// CR-220: an approved reply always ends. When the retries of its send run
// out the draft goes back to its approver; when it may have left, it waits
// for Needs a look, and what a person says there finishes it.
import { RETRY_DELAYS_SECONDS, SEND_SPACING_MAX_SECONDS } from "@ce/core/constants";
import { parseEvent } from "@ce/core/events";
import { draftReminders, eq, messages } from "@ce/db";
import { describe, expect, it } from "vitest";
import { runHandler } from "../../events/run-handler.ts";
import { eventOf } from "../inbound/fixtures/inbound.ts";
import { servers } from "../triage/fixtures/triage.ts";
import { settleStuck } from "../send/stuck.ts";
import { approveDraft } from "./approve.ts";
import {
  approvalContext,
  approvalRows,
  approverFor,
  clock,
  db,
  draftOf,
  eventsOfType,
  fireAlarm,
  runHandlers,
  sentReplies,
  untilSent,
  useApproval,
  waitingDraft,
  type WaitingDraft,
} from "./fixtures/approval.ts";
import { replySender } from "./handlers.ts";

useApproval();

/** Approves the draft once the mailbox's gap after the cold email is over. */
async function approve(replied: WaitingDraft) {
  clock.advance(SEND_SPACING_MAX_SECONDS * 1000);
  const context = approvalContext(approverFor(replied.workspaceId));
  await approveDraft(context, { draftId: replied.draftId, version: replied.version });
  return context;
}

const LAST_TRY = RETRY_DELAYS_SECONDS.length + 1;

/** Holds the approved reply and lets it go. */
async function release(replied: WaitingDraft) {
  await runHandlers(replied.workspaceId, ["draft.approved"]);
  const isOut = async () =>
    (await eventsOfType(replied.workspaceId, ["draft.released"])).length > 0;
  // The mailbox's catch-up reads share the alarm.
  for (let alarm = 0; alarm < 5 && !(await isOut()); alarm += 1)
    await fireAlarm(replied.mailbox.mailboxId);
}

/** Runs the released reply's send for its `attempt`-th try. */
async function trySending(replied: WaitingDraft, attempt: number) {
  const [released] = await eventsOfType(replied.workspaceId, ["draft.released"]);
  if (released === undefined) throw new Error("the reply was not released");
  const { runtime, logger } = approvalContext(approverFor(replied.workspaceId));
  const event = parseEvent(eventOf(released));
  return await runHandler(runtime, event, replySender(), attempt, logger);
}

const remindersOf = async (draftId: string) =>
  await db()
    .forInstance()
    .select(draftReminders, { where: eq(draftReminders.draftId, draftId) });

describe("an approved reply that does not simply go", () => {
  it("CR-220 goes back to its approver, reminders and all, once the retries ran out", async () => {
    const replied = await waitingDraft();
    await approve(replied);
    await release(replied);
    servers.failNext("smtp", "unavailable");
    expect(await trySending(replied, LAST_TRY)).toEqual({ kind: "followed_up" });
    expect(await draftOf(replied.workspaceId, replied.draftId)).toMatchObject({
      status: "needs_approval",
      statusReason: "send_failed",
    });
    expect((await approvalRows(replied.workspaceId))[0]?.state).toBe("failed");
    expect(await remindersOf(replied.draftId)).toHaveLength(1);
    // Approved again, it goes.
    await approve(replied);
    expect(await untilSent(replied)).toBe("sent");
  });

  it.each([
    ["sent", "sent", "sent"],
    ["failed", "needs_approval", "failed"],
  ] as const)(
    "CR-220 one that may have left waits for a person, and marked %s it is %s",
    async (outcome, status, state) => {
      const replied = await waitingDraft();
      const { runtime, logger } = await approve(replied);
      const { workspaceId } = replied;
      await release(replied);
      servers.failNext("smtp", "unavailable");
      expect(await trySending(replied, 1)).toMatchObject({ kind: "retry" });
      // As when the server's answer to the next try was lost.
      const workspace = db().forWorkspace(workspaceId);
      await workspace.update(messages, { status: "sending" }, eq(messages.purpose, "reply"));
      expect(await trySending(replied, LAST_TRY)).toEqual({ kind: "followed_up" });
      expect((await draftOf(workspaceId, replied.draftId)).status).toBe("sending");
      clock.advance(24 * 3_600_000);
      const [stuck] = await sentReplies(workspaceId);
      if (stuck === undefined) throw new Error("no reply was claimed");
      await settleStuck(
        { runtime, logger, actor: "usr_owner", correlationId: stuck.id },
        stuck,
        outcome,
      );
      await runHandlers(workspaceId, ["message.sent", "send.failed"]);
      expect((await draftOf(workspaceId, replied.draftId)).status).toBe(status);
      expect((await approvalRows(workspaceId)).at(-1)?.state).toBe(state);
    },
  );
});
