/**
 * Triage as the simulation stands it in: the `triage_results` row triage
 * stores for a reply (completed with the intent's actions, or waiting for a
 * person), and the `triage.completed` event it commits with it, run through
 * the sequence engine's handler. Fake values only.
 */
import type { Id } from "@ce/core/ids";
import { eq, triageResults } from "@ce/db";
import type { EventHandler } from "../../../src/events/registry.ts";
import { db, eventOf, handle } from "../../../src/features/sequences/fixtures/sequences.ts";
import { INTENT_TABLE, type TriageIntent } from "../../../src/features/triage/intents.ts";

export interface TriagedReply {
  readonly workspaceId: Id<"ws">;
  readonly mailboxId: string;
  readonly messageId: Id<"msg">;
  readonly threadId: Id<"thr">;
}

/** Stores the reply's triage row: the intent's decision, or (null) waiting for a person. */
export async function storeTriage(reply: TriagedReply, intent: TriageIntent | null) {
  const database = db();
  const workspace = database.forWorkspace(reply.workspaceId);
  const decided = {
    status: intent === null ? ("needs_review" as const) : ("completed" as const),
    intent,
    confidence: intent === null ? null : 0.9,
    source: intent === null ? null : ("model" as const),
    reviewReason: intent === null ? "low_confidence" : null,
    actions: intent === null ? [] : [...INTENT_TABLE[intent].actions],
  };
  const [existing] = await workspace.select(triageResults, {
    where: eq(triageResults.messageId, reply.messageId),
    limit: 1,
  });
  await database.batch([
    existing === undefined
      ? workspace.insert(triageResults, {
          messageId: reply.messageId,
          threadId: reply.threadId,
          mailboxId: reply.mailboxId,
          summary: null,
          details: null,
          promptVersion: null,
          ...decided,
        })
      : workspace.update(triageResults, decided, eq(triageResults.messageId, reply.messageId)),
  ]);
}

/** Stores the decision and runs the sequence engine's `triage.completed` handler on it. */
export async function triage(applier: EventHandler, reply: TriagedReply, intent: TriageIntent) {
  await storeTriage(reply, intent);
  const plan = INTENT_TABLE[intent];
  return await handle(
    applier,
    eventOf("triage.completed", reply.workspaceId, {
      messageId: reply.messageId,
      threadId: reply.threadId,
      mailboxId: reply.mailboxId,
      contactId: null,
      companyId: null,
      intent,
      confidence: 0.9,
      source: "model",
      actions: [...plan.actions],
      reply: plan.reply,
      resumeOn: null,
      followUpOn: null,
    }),
  );
}
