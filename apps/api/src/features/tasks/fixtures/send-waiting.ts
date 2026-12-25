/** Approving and sending the draft that waits in a conversation, as its mailbox's owner (CR-185). */
import { expect } from "vitest";
import { approveDraft } from "../../approval/approve.ts";
import { approvalContext, approverFor, untilSent } from "../../approval/fixtures/approval.ts";
import { draftRows } from "../../drafting/fixtures/drafting.ts";
import { settle, type Conversation } from "./replies.ts";

/** A person approves the waiting draft, and it is sent. */
export async function sendWaiting(talk: Conversation): Promise<void> {
  const draft = (await draftRows(talk.workspaceId)).find(
    ({ status }) => status === "needs_approval",
  );
  if (draft === undefined) throw new Error("nothing waits for approval");
  const { id: draftId, version } = draft;
  await approveDraft(approvalContext(approverFor(talk.workspaceId)), { draftId, version });
  const { workspaceId, mailbox } = talk;
  expect(await untilSent({ workspaceId, mailbox, draftId, version } as never)).toBe("sent");
  await settle(workspaceId);
}
