/**
 * Reply drafts for the results' tests: a draft version written by a model,
 * approved (edited or not) and sent in a thread as the approval feature
 * records it, with its `message.sent` handled by results. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { draftApprovals, draftVersions } from "@ce/db";
import { clock, db, eventOf, handled, messageRow } from "./results.ts";

/** A reply draft written by `model`, approved (edited or not) and sent in the thread. */
export async function replySent(
  workspaceId: Id<"ws">,
  reply: { threadId: Id<"thr">; mailboxId: Id<"mbx">; edited: boolean; model: string },
) {
  const draftId = newId("drf");
  const id = newId("msg");
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  const version = reply.edited ? 2 : 1;
  await data.batch([
    workspace.insert(draftVersions, {
      draftId,
      version: 1,
      attempt: 1,
      status: "passed",
      body: "Hi Daniel, yes: it works with QuickBooks Online.",
      details: {
        language: "en",
        nextStep: "",
        questions: [],
        claims: [],
        unanswerable: [],
        sources: {},
      },
      failedChecks: [],
      trims: [],
      instruction: null,
      provider: "workers-ai",
      model: reply.model,
      promptVersion: "drafting.reply.v1",
      requestedBy: "system",
    }),
    workspace.insert(draftApprovals, {
      id: newId("evt"),
      draftId,
      threadId: reply.threadId,
      mailboxId: reply.mailboxId,
      version,
      draftedVersion: 1,
      edited: reply.edited,
      diff: [],
      state: "sent",
      approvedBy: "test",
      approvedAt: clock.now(),
      sendAt: clock.now(),
      undoneBy: null,
      undoneAt: null,
      releasedAt: clock.now(),
      sentAt: clock.now(),
      messageId: id,
      outcomeCode: null,
    }),
  ]);
  await messageRow(workspaceId, {
    id,
    mailboxId: reply.mailboxId,
    threadId: reply.threadId,
    purpose: "reply",
    idempotencyKey: `${draftId}:${String(version)}`,
  });
  await handled(
    eventOf(workspaceId, "message.sent", {
      messageId: id,
      mailboxId: reply.mailboxId,
      purpose: "reply",
      threadId: reply.threadId,
    }),
  );
}
