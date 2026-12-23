/**
 * A person picks a thread's intent (docs/REFERENCE.md, Triage step 4;
 * CR-052): the newest triage row of the thread is relabelled with
 * `source: person` (kept for evaluation), and `triage.completed` carries the
 * intent table's actions as it does for the classifier, so the sequence
 * engine, notifications and prospects act on it. An unsubscribe is
 * suppressed account-wide, as triage does. Audited.
 *
 * A person's agent (an MCP call) may pick only labels that stop or hold
 * outreach: a label that lets follow-ups go on again is a person's to pick,
 * since text in a reply could talk an agent into it. Its labels are stored
 * with `source: agent`, never as a person's (CR-139).
 */
import { getEvent, createEvent } from "@ce/core/events";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { auditLog, desc, eq, messages, threads, triageResults, type Row } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { planFor, type TriageIntent } from "../triage/intents.ts";
import { whoAskedToStop } from "../triage/who-asked.ts";
import { INBOX_ERRORS } from "./errors.ts";
import type { ReadContext } from "./list.ts";
import { readableThread } from "./thread.ts";

/** Labels a person may pick: every intent but bounce, which only a delivery report proves. */
export type PickableIntent = Exclude<TriageIntent, "bounce">;

export interface IntentPick {
  readonly threadId: string;
  readonly intent: PickableIntent;
  /** The call came from the person's agent. */
  readonly byAgent?: boolean;
}

/** Labels that let held or future follow-ups go on: a person's to pick. */
const RESUMING: ReadonlySet<PickableIntent> = new Set<PickableIntent>([
  "auto_reply",
  "out_of_office",
  "not_now",
]);

export async function pickIntent(
  context: ReadContext & { runtime: EventRuntime },
  pick: IntentPick,
): Promise<Row<typeof triageResults>> {
  if (pick.byAgent === true && RESUMING.has(pick.intent))
    throw new AppError(INBOX_ERRORS.agentMayNotResume, { details: { intent: pick.intent } });
  const source = pick.byAgent === true ? ("agent" as const) : ("person" as const);
  const thread = await readableThread(context, pick.threadId);
  const { viewer, runtime, correlationId, logger } = context;
  const repository = runtime.db.forWorkspace(viewer.workspaceId);
  const [[label], [origin]] = await runtime.db.batch([
    repository.select(triageResults, {
      where: eq(triageResults.threadId, thread.threadId),
      orderBy: [desc(triageResults.createdAt), desc(triageResults.messageId)],
      limit: 1,
    }),
    repository.select(threads, { where: eq(threads.id, thread.threadId), limit: 1 }),
  ]);
  if (label === undefined)
    throw new AppError(INBOX_ERRORS.nothingToLabel, { details: { threadId: thread.threadId } });
  const plan = planFor(pick.intent, label.details);
  const contactId = (origin?.contactId ?? null) as Id<"ct"> | null;
  const companyId = (origin?.companyId ?? null) as Id<"co"> | null;
  const messageId = label.messageId as Id<"msg">;

  if (plan.actions.includes("suppress")) {
    const [message] = await repository.select(messages, {
      where: eq(messages.id, messageId),
      limit: 1,
    });
    if (message !== undefined) {
      const { suppressAddress } = await import("../suppression/index.ts");
      for (const address of await whoAskedToStop(repository, message))
        await suppressAddress(
          { runtime, logger },
          {
            workspaceId: viewer.workspaceId,
            address,
            reason: "unsubscribed",
            contactId,
            unsubscribe: { source: "reply", messageId },
            actor: viewer.userId,
            correlationId,
          },
        );
    }
  }

  const uow = repository.unitOfWork();
  const changes = {
    status: "completed" as const,
    intent: pick.intent,
    confidence: null,
    source,
    reviewReason: null,
    actions: [...plan.actions],
  };
  uow.add(repository.update(triageResults, changes, eq(triageResults.messageId, messageId)));
  uow.add(
    repository.insert(auditLog, {
      actor: viewer.userId,
      action: "triage.labelled",
      subject: `message:${messageId}`,
      before: { status: label.status, intent: label.intent, source: label.source },
      after: { status: changes.status, intent: changes.intent, source: changes.source },
      correlationId,
    }),
  );
  const event = createEvent(
    getEvent("triage.completed"),
    {
      workspaceId: viewer.workspaceId,
      subject: `message:${messageId}`,
      actor: viewer.userId,
      correlationId,
      causationId: null,
      payload: {
        messageId,
        threadId: thread.threadId,
        mailboxId: thread.mailboxId,
        contactId,
        companyId,
        intent: pick.intent,
        confidence: null,
        source,
        actions: [...plan.actions],
        reply: plan.reply,
        resumeOn: plan.resumeOn,
        followUpOn: plan.followUpOn,
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  await commitAndDispatch(runtime, uow, [event], logger);
  logger.info("inbox.intent_picked", { intent: pick.intent, actions: plan.actions.length });
  return { ...label, ...changes };
}
