/**
 * Replies as tasks (CR-185): the event handlers, registered in
 * `src/events/handlers/index.ts`.
 *
 * - `triage.needs_review` with reason `agent`: a task to read the reply;
 * - `task.finished`: the label is set, or the answer becomes a draft;
 * - `triage.completed`: a reply labelled in the inbox needs no reading, one
 *   whose label asks for no answer gets none (CR-221), and
 *   someone who said no has no open tasks left;
 * - `message.sent`, `message.stored` (our own) and `draft.created` by a
 *   person: the reply is answered, so nobody writes it again;
 * - `task.late`: the workspace's holding reply is put up for approval;
 * - `contact.suppressed`: no more work about someone who gets no more mail.
 *
 * The task to answer is added by drafting.
 * Idempotent: a message has one task of each kind, and a task that ended
 * is left alone.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { ANSWER_REPLY, READ_REPLY } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { and, eq, inJsonList, isNotNull, messages, tasks } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import type { Condition, TaskContext, TaskRow } from "../context.ts";
import type { HandlerBatch } from "./apply.ts";
import type { WorkContext } from "./material.ts";

export const REPLY_TASK_HANDLERS = Object.freeze({
  read: "tasks.reply_to_read",
  applied: "tasks.result_applied",
  held: "tasks.holding_reply",
  labelled: "tasks.reply_labelled",
  answered: "tasks.reply_answered",
  suppressed: "tasks.contact_suppressed",
});

/** The task system as an event's handler works with it. */
export async function taskContextOf(
  event: EventEnvelope,
  { logger }: HandlerContext,
): Promise<WorkContext> {
  // Loaded on first use: the event runtime imports the handler registry.
  const { runtimeOn } = await import("../../sequences/deps.ts");
  const env = await workerEnv();
  const runtime = runtimeOn(env);
  const workspaceId = parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" });
  return {
    runtime,
    repository: runtime.db.forWorkspace(workspaceId),
    workspaceId,
    correlationId: event.correlationId,
    logger,
    blobs: env.BLOBS,
  };
}

const ids = {
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
};
const toReview = z.object({ ...ids, reason: z.string(), intent: z.string().nullable() });
const labelled = z.object({
  ...ids,
  contactId: idSchema("ct").nullable(),
  actions: z.array(z.string()),
  reply: z.string(),
  intent: z.string(),
});
const aboutTask = z.object({ taskId: idSchema("tsk"), threadId: idSchema("thr").nullable() });
const ours = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr").nullable(),
  direction: z.string().optional(),
});
const drafted = z.object({ messageId: idSchema("msg"), cause: z.string() });
const suppressed = z.object({ contactId: idSchema("ct").nullable() });

const handler = (
  name: string,
  handle: (event: EventEnvelope, context: HandlerContext) => Promise<void>,
): EventHandler => Object.freeze({ name, handle });

export const replyToRead = () =>
  handler(REPLY_TASK_HANDLERS.read, async (event, context) => {
    const payload = parseWith(toReview, event.payload, { source: "triage.needs_review payload" });
    if (payload.reason !== "agent") return;
    const { askToRead } = await import("./list.ts");
    await askToRead(await taskContextOf(event, context), payload, {
      mayStop: payload.intent === "unsubscribe",
    });
  });

type OnTask = (work: WorkContext, batch: HandlerBatch, task: TaskRow) => Promise<void>;

/** Does something with the event's task, when it is about a conversation. */
const onTask = (name: string, load: () => Promise<OnTask>) =>
  handler(name, async (event, context) => {
    const payload = parseWith(aboutTask, event.payload, { source: `${event.type} payload` });
    if (payload.threadId === null) return;
    const [act, { findTask }, { sinkOf }] = await Promise.all([
      load(),
      import("../change.ts"),
      import("../../drafting/handlers.ts"),
    ]);
    const work = await taskContextOf(event, context);
    const task = await findTask(work, payload.taskId, null);
    if (task !== null)
      await act(work, { repository: context.repository, sink: sinkOf(context) }, task);
  });

export const resultApplier = () =>
  onTask(REPLY_TASK_HANDLERS.applied, async () => (await import("./apply.ts")).applyResult);

export const replyHeld = () =>
  onTask(REPLY_TASK_HANDLERS.held, async () => (await import("./holding.ts")).holdReply);

const NO_MORE_MAIL = ["suppress", "close_contact"];

export const replyLabelled = () =>
  handler(REPLY_TASK_HANDLERS.labelled, async (event, context) => {
    const payload = parseWith(labelled, event.payload, { source: "triage.completed payload" });
    const { cancelTasks, ofKind } = await import("./list.ts");
    const work = await taskContextOf(event, context);
    const toRead = and(eq(tasks.messageId, payload.messageId), await ofKind(work, READ_REPLY));
    await cancelTasks(work, toRead, "labelled");
    if (payload.reply === "none") {
      const toAnswer = await ofKind(work, ANSWER_REPLY);
      await cancelTasks(work, and(eq(tasks.messageId, payload.messageId), toAnswer), "labelled");
    }
    if (!payload.actions.some((action) => NO_MORE_MAIL.includes(action))) return;
    const inThread = and(eq(tasks.threadId, payload.threadId), isNotNull(tasks.messageId));
    await cancelTasks(work, inThread, "no_more_mail");
    if (payload.contactId !== null)
      await cancelTasks(work, eq(tasks.contactId, payload.contactId), "no_more_mail");
  });

/** Ends the tasks to answer that match. */
async function endAnswer(context: TaskContext, where: Condition): Promise<void> {
  const { cancelTasks, ofKind } = await import("./list.ts");
  await cancelTasks(context, and(where, await ofKind(context, ANSWER_REPLY)), "answered");
}

/** Our own mail in the conversation, sent here or from the mailbox itself. */
export const replyAnswered = () =>
  handler(REPLY_TASK_HANDLERS.answered, async (event, context) => {
    const payload = parseWith(ours, event.payload, { source: `${event.type} payload` });
    if (payload.threadId === null || payload.direction === "inbound") return;
    const [{ answeredBy }, { isHoldingReply }] = await Promise.all([
      import("./list.ts"),
      import("./holding.ts"),
    ]);
    const [sent] = await context.repository.select(messages, {
      where: eq(messages.id, payload.messageId),
      limit: 1,
    });
    if (await isHoldingReply(context.repository, sent?.idempotencyKey ?? null)) return;
    const answered = await answeredBy(context, payload.threadId, payload.messageId);
    await endAnswer(await taskContextOf(event, context), inJsonList(tasks.messageId, answered));
  });

/** A person started the answer themselves. */
export const answerStarted = () =>
  handler(REPLY_TASK_HANDLERS.answered, async (event, context) => {
    const payload = parseWith(drafted, event.payload, { source: "draft.created payload" });
    if (payload.cause !== "rewrite") return;
    await endAnswer(await taskContextOf(event, context), eq(tasks.messageId, payload.messageId));
  });

export const workEnder = () =>
  handler(REPLY_TASK_HANDLERS.suppressed, async (event, context) => {
    const { contactId } = parseWith(suppressed, event.payload, {
      source: "contact.suppressed payload",
    });
    if (contactId === null) return;
    const { cancelTasks } = await import("./list.ts");
    const work = await taskContextOf(event, context);
    await cancelTasks(work, eq(tasks.contactId, contactId), "no_more_mail");
  });
