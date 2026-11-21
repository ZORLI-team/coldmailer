/**
 * The demo inbox's triage labels (T-033): each demo thread's reply labelled
 * with the example's intent, confidence and summary, by the classifier, with
 * the actions the intent table (docs/REFERENCE.md) gives it. Rows only, as
 * triage stores them; rewritten on every seed.
 */
import { inArray, triageResults } from "@ce/db";
import type { DemoIntent, DemoThread } from "./types.ts";
import { demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

/** The intent table's actions (docs/REFERENCE.md, Triage) for the demo's intents. */
export const DEMO_TRIAGE_ACTIONS: Readonly<Record<DemoIntent, readonly string[]>> = Object.freeze({
  interested: ["stop_company", "notify_owner"],
  question: ["stop_company"],
  referral: ["stop_contact", "create_referral"],
  not_now: ["stop_contact", "follow_up"],
  out_of_office: ["pause_contact"],
});

function rowOf(thread: DemoThread) {
  const reply = thread.messages.filter((message) => message.direction === "inbound").at(-1);
  if (reply === undefined) return [];
  return [
    {
      messageId: reply.id,
      threadId: thread.id,
      mailboxId: demoMailboxId(),
      status: "completed" as const,
      intent: thread.intent,
      confidence: thread.confidence,
      source: "model" as const,
      reviewReason: null,
      summary: thread.summary,
      details: {
        questions: [],
        proposedTimes: [],
        returnDate: null,
        referral: null,
        followUpDate: null,
        language: "en",
      },
      actions: [...DEMO_TRIAGE_ACTIONS[thread.intent]],
      promptVersion: "triage.classify.v1",
    },
  ];
}

export const triageWriter: DemoWriter = {
  name: "triage",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const rows = data.threads.flatMap(rowOf);
    const messageIds = rows.map((row) => row.messageId);
    context.uow.add(workspace.delete(triageResults, inArray(triageResults.messageId, messageIds)));
    for (const row of rows) context.uow.add(workspace.insert(triageResults, row));
    return rows.length;
  },
};
