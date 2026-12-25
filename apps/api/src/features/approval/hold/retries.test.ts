// CR-139: an approved reply whose release keeps failing is held again along
// RETRY_DELAYS_SECONDS, not every few seconds for ever; once they run out
// the approval fails and the draft waits for its approver again. The draft
// row is removed under the hold so every release throws.
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { draftReminders, drafts, eq } from "@ce/db";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { approveDraft } from "../approve.ts";
import {
  approvalContext,
  approvalRows,
  approverFor,
  clock,
  coordinatorOf,
  db,
  fireAlarm,
  runHandlers,
  useApproval,
  waitingDraft,
} from "../fixtures/approval.ts";

useApproval();

/** When the coordinator holds the draft's reply until, or null when it holds none. */
async function heldUntil(mailboxId: Parameters<typeof coordinatorOf>[0], draftId: string) {
  return await runInDurableObject(coordinatorOf(mailboxId), async (_instance, state) => {
    const hold = await state.storage.get<{ dueAt: number }>(`reply_hold:${draftId}`);
    return hold?.dueAt ?? null;
  });
}

describe("a release that keeps failing", () => {
  it("CR-139 is retried along RETRY_DELAYS_SECONDS, then the approval fails and the draft waits again", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    await approveDraft(context, { draftId: replied.draftId, version: replied.version });
    await runHandlers(replied.workspaceId, ["draft.approved"]);
    const database = db();
    await database.batch([
      database.forWorkspace(replied.workspaceId).delete(drafts, eq(drafts.id, replied.draftId)),
    ]);
    const mailboxId = replied.mailbox.mailboxId;
    await fireAlarm(mailboxId);
    const waits: number[] = [];
    for (let run = 0; run < RETRY_DELAYS_SECONDS.length; run += 1) {
      const [approval] = await approvalRows(replied.workspaceId);
      expect(approval?.state).toBe("pending");
      const dueAt = (await heldUntil(mailboxId, replied.draftId)) ?? 0;
      waits.push(dueAt - clock.now());
      clock.set(dueAt);
      await runDurableObjectAlarm(coordinatorOf(mailboxId));
    }
    expect(waits).toEqual(RETRY_DELAYS_SECONDS.map((seconds) => seconds * MS_PER_SECOND));
    const [failed] = await approvalRows(replied.workspaceId);
    expect(failed).toMatchObject({ state: "failed", outcomeCode: "approval.release_failed" });
    const reminders = await database
      .forInstance()
      .select(draftReminders, { where: eq(draftReminders.draftId, replied.draftId) });
    expect(reminders).toHaveLength(1);
    expect(await heldUntil(mailboxId, replied.draftId)).toBeNull();
  });
});
