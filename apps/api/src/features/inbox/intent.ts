/**
 * A person picks a thread's intent (docs/REFERENCE.md, Triage step 4;
 * CR-052): the newest triage row of the thread is relabelled with
 * `source: person` (kept for evaluation), and `triage.completed` carries the
 * intent table's actions as it does for an agent, so the sequence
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
import type { Logger } from "@ce/core/logger";
import {
  auditLog,
  desc,
  eq,
  messages,
  threads,
  triageResults,
  type Row,
  type TriageDetails,
} from "@ce/db";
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
export const RESUMING: ReadonlySet<PickableIntent> = new Set<PickableIntent>([
  "auto_reply",
  "out_of_office",
  "not_now",
]);

export interface LabelContext {
  readonly runtime: EventRuntime;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: string;
  readonly logger: Logger;
}

export interface Labelling {
  readonly intent: PickableIntent;
  readonly source: "person" | "agent";
  /** Whose decision it is, for the audit log. */
  readonly by: string;
  /** Whom the event names; null when nobody has seen the reply yet, so that its owner is told. */
  readonly actor: string | null;
  /** What an agent read in the reply besides the label (CR-185). */
  readonly reading?: { readonly summary: string | null; readonly details: TriageDetails };
}

type LabelRow = Row<typeof triageResults>;

/** Gives the triaged message of `label` its intent, with all that the intent table asks for. */
export async function labelMessage(
  context: LabelContext,
  label: LabelRow,
  { intent, source, by, actor, reading }: Labelling,
): Promise<LabelRow> {
  const { runtime, workspaceId, correlationId, logger } = context;
  const repository = runtime.db.forWorkspace(workspaceId);
  const [origin] = await repository.select(threads, {
    where: eq(threads.id, label.threadId),
    limit: 1,
  });
  const plan = planFor(intent, reading?.details ?? label.details, runtime.now());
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
            workspaceId,
            address,
            reason: "unsubscribed",
            contactId,
            unsubscribe: { source: "reply", messageId },
            actor,
            correlationId,
          },
        );
    }
  }

  const uow = repository.unitOfWork();
  const changes = {
    status: "completed" as const,
    intent,
    confidence: null,
    source,
    reviewReason: null,
    actions: [...plan.actions],
    ...reading,
  };
  uow.add(repository.update(triageResults, changes, eq(triageResults.messageId, messageId)));
  uow.add(
    repository.insert(auditLog, {
      actor: by,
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
      workspaceId,
      subject: `message:${messageId}`,
      actor,
      correlationId: correlationId,
      causationId: null,
      payload: {
        messageId,
        threadId: label.threadId,
        mailboxId: label.mailboxId,
        contactId,
        companyId,
        intent,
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
  logger.info("inbox.intent_picked", { intent, actions: plan.actions.length });
  return { ...label, ...changes };
}

export async function pickIntent(
  context: ReadContext & { runtime: EventRuntime },
  pick: IntentPick,
): Promise<LabelRow> {
  const { viewer, runtime, correlationId, logger } = context;
  const { userId, workspaceId } = viewer;
  if (pick.byAgent === true && RESUMING.has(pick.intent))
    throw new AppError(INBOX_ERRORS.agentMayNotResume, { details: { intent: pick.intent } });
  const thread = await readableThread(context, pick.threadId);
  const [label] = await runtime.db.forWorkspace(workspaceId).select(triageResults, {
    where: eq(triageResults.threadId, thread.threadId),
    orderBy: [desc(triageResults.createdAt), desc(triageResults.messageId)],
    limit: 1,
  });
  if (label === undefined)
    throw new AppError(INBOX_ERRORS.nothingToLabel, { details: { threadId: thread.threadId } });
  return await labelMessage({ runtime, workspaceId, correlationId, logger }, label, {
    intent: pick.intent,
    source: pick.byAgent === true ? "agent" : "person",
    by: userId,
    actor: userId,
  });
}
