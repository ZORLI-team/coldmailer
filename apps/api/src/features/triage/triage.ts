/**
 * Triage of one stored message (F-027): header rules first (AC-F027-1), then
 * a plain request to stop (CR-164), then the classifier on the reply's newest text (AC-F027-2), Needs a look below
 * TRIAGE_CONFIDENCE_MIN or when no model could answer (AC-F027-3) or when
 * the workspace's agents read its replies (CR-185), and the
 * intent table's actions (AC-F027-4): an unsubscribe is suppressed here,
 * everything else travels in `triage.completed`. The triage row and its
 * event are added to the handler's batch, with its processed mark.
 */
import type { EventEnvelope, EventInput } from "@ce/core/events";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { READ_REPLY } from "@ce/core/tasks";
import {
  and,
  desc,
  eq,
  lt,
  messages,
  threads,
  triageResults,
  type ScopedRepository,
  type TriageDetails,
} from "@ce/db";
import type { HandlerContext } from "../../events/registry.ts";
import type { ModelRunner } from "../models/index.ts";
import type { SuppressContext } from "../suppression/index.ts";
import { agentsDo } from "../tasks/replies/setting.ts";
import {
  classifyReply,
  decide,
  decideAutomatic,
  leftToAgent,
  ruled,
  type ClassifierCall,
  type Decision,
} from "./classify.ts";
import { TRIAGE_ERRORS } from "./errors.ts";
import { planFor, type IntentPlan } from "./intents.ts";
import { CLASSIFY_PROMPT_VERSION } from "./prompts/classify-v1.ts";
import { readStored, type BlobReader } from "./read.ts";
import { headerVerdict } from "./rules.ts";
import { returnDateIn } from "./return-date.ts";
import { asksToStop } from "./stop-words.ts";
import { mayAskToStop, saysAway } from "./away-words.ts";
import { whoAskedToStop } from "./who-asked.ts";

export interface TriageTarget {
  readonly workspaceId: Id<"ws">;
  readonly messageId: Id<"msg">;
  readonly mailboxId: Id<"mbx">;
  readonly threadId: Id<"thr">;
  readonly bounce: boolean;
}

export interface TriageDeps {
  readonly runner: ModelRunner;
  readonly blobs: BlobReader;
  /** Suppresses an unsubscribe's address (the instance-wide list). */
  readonly suppression: () => Promise<SuppressContext>;
  readonly logger: Logger;
}

type MessageRow = typeof messages.$inferSelect;

/** The last email we sent in the conversation before `row`; null when there is none. */
export async function lastSentBefore(
  repository: ScopedRepository,
  row: MessageRow,
): Promise<MessageRow | null> {
  if (row.threadId === null) return null;
  const [sent] = await repository.select(messages, {
    where: and(
      eq(messages.mailboxId, row.mailboxId),
      eq(messages.threadId, row.threadId),
      eq(messages.direction, "outbound"),
      lt(messages.createdAt, row.createdAt),
    ),
    orderBy: [desc(messages.createdAt)],
    limit: 1,
  });
  return sent ?? null;
}

export async function lastSentText(
  repository: ScopedRepository,
  blobs: BlobReader,
  row: MessageRow,
): Promise<string | null> {
  const rawKey = (await lastSentBefore(repository, row))?.rawKey ?? null;
  return rawKey === null ? null : (await readStored(blobs, rawKey)).text;
}

/** What an absence notice says when only rules read it; null when it names no day (CR-186). */
const awayUntil = (returnDate: string | null): TriageDetails | null =>
  returnDate === null
    ? null
    : {
        ...{ questions: [], proposedTimes: [], referral: null, followUpDate: null },
        ...{ language: null, returnDate },
      };

async function decideFor(
  deps: TriageDeps,
  repository: ScopedRepository,
  target: TriageTarget,
  row: MessageRow,
  call: ClassifierCall,
): Promise<{ decision: Decision; asked: boolean }> {
  if (target.bounce) return { decision: ruled("bounce"), asked: false };
  if (row.rawKey === null)
    throw new AppError(TRIAGE_ERRORS.rawMissing, { details: { messageId: row.id } });
  const read = await readStored(deps.blobs, row.rawKey);
  const arrivedOn = new Date(row.sentAt ?? row.createdAt).toISOString().slice(0, 10);
  const verdict = headerVerdict({ bounce: false, headers: read.headers, subject: read.subject });
  if (verdict === "unsubscribe") return { decision: ruled("unsubscribe"), asked: false };
  // CR-164: a person's plain "stop" never waits for a model.
  if (verdict === null && asksToStop(read.text))
    return { decision: ruled("unsubscribe"), asked: false };
  // An automatic reply nobody reads is an absence notice when its words say so (CR-185).
  const unread = () =>
    saysAway(read.subject, read.text)
      ? ruled("out_of_office", awayUntil(returnDateIn(read.text, arrivedOn)))
      : ruled("auto_reply");
  if (await agentsDo(repository, READ_REPLY))
    return {
      decision: verdict === "auto_reply" ? unread() : leftToAgent(mayAskToStop(read.text)),
      asked: false,
    };
  const classification = await classifyReply(deps.runner, call, {
    arrivedOn,
    automatic: verdict === "auto_reply",
    subject: read.subject,
    reply: read.text,
    attachments: read.attachments,
    lastSent: await lastSentText(repository, deps.blobs, row),
  });
  if (verdict !== "auto_reply") return { decision: decide(classification), asked: true };
  return {
    decision: classification.kind === "failed" ? unread() : decideAutomatic(classification),
    asked: true,
  };
}

const NO_PLAN: IntentPlan = { actions: [], reply: "none", resumeOn: null, followUpOn: null };

/** Triages the message; adds its row and event to the handler's batch. */
export async function triageMessage(
  deps: TriageDeps,
  context: HandlerContext,
  event: EventEnvelope,
  target: TriageTarget,
): Promise<Decision | null> {
  const repository = context.repository;
  const [done] = await repository.select(triageResults, {
    where: eq(triageResults.messageId, target.messageId),
    limit: 1,
  });
  if (done !== undefined) return null;
  const [row] = await repository.select(messages, {
    where: eq(messages.id, target.messageId),
    limit: 1,
  });
  if (row === undefined)
    throw new AppError(TRIAGE_ERRORS.messageMissing, { details: { messageId: target.messageId } });
  const [thread] = await repository.select(threads, {
    where: eq(threads.id, target.threadId),
    limit: 1,
  });
  const contactId = (thread?.contactId ?? null) as Id<"ct"> | null;
  const companyId = (thread?.companyId ?? null) as Id<"co"> | null;
  const call: ClassifierCall = {
    workspaceId: target.workspaceId,
    scope: { mailboxId: target.mailboxId },
    actor: null,
    correlationId: event.correlationId,
  };
  const { decision, asked } = await decideFor(deps, repository, target, row, call);
  const plan =
    decision.status === "completed" ? planFor(decision.intent, decision.details) : NO_PLAN;

  if (plan.actions.includes("suppress")) {
    const { suppressAddress } = await import("../suppression/index.ts");
    const suppression = await deps.suppression();
    for (const address of await whoAskedToStop(repository, row))
      await suppressAddress(suppression, {
        workspaceId: target.workspaceId,
        address,
        reason: "unsubscribed",
        contactId,
        unsubscribe: { source: "reply", messageId: target.messageId },
        actor: null,
        correlationId: event.correlationId,
        causationId: event.id,
      });
  }

  context.add(
    repository.insert(triageResults, {
      messageId: target.messageId,
      threadId: target.threadId,
      mailboxId: target.mailboxId,
      status: decision.status,
      intent: decision.intent,
      confidence: decision.confidence,
      source: decision.status === "completed" ? decision.source : null,
      reviewReason: decision.status === "needs_review" ? decision.reason : null,
      summary: decision.summary,
      details: decision.details,
      actions: [...plan.actions],
      promptVersion: asked ? CLASSIFY_PROMPT_VERSION : null,
    }),
  );
  context.emit(eventFor(context, target, { contactId, companyId }, decision, plan));
  deps.logger.info("triage.decided", {
    status: decision.status,
    intent: decision.intent,
    source: decision.status === "completed" ? decision.source : null,
    asked,
  });
  return decision;
}

function eventFor(
  context: HandlerContext,
  target: TriageTarget,
  parties: { contactId: Id<"ct"> | null; companyId: Id<"co"> | null },
  decision: Decision,
  plan: IntentPlan,
): EventInput {
  const ids = {
    messageId: target.messageId,
    threadId: target.threadId,
    mailboxId: target.mailboxId,
    ...parties,
  };
  const subject = `message:${target.messageId}`;
  if (decision.status === "needs_review")
    return context.followUp("triage.needs_review", {
      subject,
      payload: {
        ...ids,
        reason: decision.reason,
        intent: decision.intent,
        confidence: decision.confidence,
      },
    });
  return context.followUp("triage.completed", {
    subject,
    payload: {
      ...ids,
      intent: decision.intent,
      confidence: decision.confidence,
      source: decision.source,
      actions: [...plan.actions],
      reply: plan.reply,
      resumeOn: plan.resumeOn,
      followUpOn: plan.followUpOn,
    },
  });
}
