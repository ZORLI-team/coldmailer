/**
 * Adding the tasks about a prospect's reply (CR-185), and ending them when
 * there is nothing left to do: the prospect wrote again, a person labelled
 * or answered it, or no more mail may go to them. A message has one task to
 * read it and one to answer it, however often its events arrive.
 */
import {
  TASK_ANSWER_REPLY_HOURS,
  TASK_POSSIBLE_STOP_MINUTES,
  TASK_READ_REPLY_MINUTES,
} from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  ANSWER_REPLY,
  isUnfinished,
  NUDGE_QUIET,
  READ_REPLY,
  REPLY_LABELS,
  UNFINISHED_TASK_STATUSES,
  type TaskCancelReason,
  type TaskField,
} from "@ce/core/tasks";
import { MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  contacts,
  drafts,
  eq,
  inArray,
  inJsonList,
  isNull,
  messages,
  ne,
  tasks,
  threads,
  triageResults,
  type Row,
} from "@ce/db";
import { addWorkingHours } from "../../approval/working-hours.ts";
import { arrivedAt } from "../../drafting/draft.ts";
import { commitChange, retrying } from "../change.ts";
import { type Condition, type TaskContext } from "../context.ts";
import { createTask, type CreatedTask, type NewTask } from "../create.ts";
import { ended } from "../states.ts";
import { typeOf, typesOf } from "../types/store.ts";
import { formWithPromises } from "./promises.ts";
import { formWithPerson } from "./referred.ts";

/** Who adds and applies these tasks. */
const PRODUCT = "system";

export interface ReplyAt {
  readonly messageId: Id<"msg">;
  readonly threadId: Id<"thr">;
  readonly mailboxId: Id<"mbx">;
}

/** Ends the unfinished tasks that match, each with why in its history; answers how many. */
export async function cancelTasks(
  context: TaskContext,
  where: Condition | undefined,
  why: TaskCancelReason,
): Promise<number> {
  const rows = await context.repository.select(tasks, {
    where: and(where, inArray(tasks.status, [...UNFINISHED_TASK_STATUSES])),
  });
  for (const { id } of rows)
    await retrying(context, id, null, async (task) => {
      if (!isUnfinished(task.status)) return;
      await commitChange(
        context,
        task,
        ended("cancelled", context.runtime.now()),
        { kind: "cancelled", data: { why } },
        { event: { type: "task.cancelled" } },
      );
    });
  return rows.length;
}

/** The tasks of the starter type with this key. */
export async function ofKind(context: TaskContext, key: string): Promise<Condition> {
  const { runtime, repository } = context;
  const type = (await typesOf({ db: runtime.db, repository })).find((each) => each.key === key);
  return eq(tasks.typeId, type?.id ?? "");
}

/** The tasks about their earlier messages; events can arrive in another order (CR-221). */
async function earlier(context: TaskContext, { threadId, messageId }: ReplyAt) {
  return and(
    eq(tasks.threadId, threadId),
    inJsonList(tasks.messageId, await answeredBy(context, threadId, messageId)),
    // What a rule asked for, such as a demo, is still wanted.
    isNull(tasks.ruleId),
  );
}

/** The prospect's messages of the conversation that this message came after. */
export async function answeredBy(
  { repository }: Pick<TaskContext, "repository">,
  threadId: string,
  messageId: string,
): Promise<string[]> {
  const rows = await repository.select(messages, { where: eq(messages.threadId, threadId) });
  const after = rows.find(({ id }) => id === messageId);
  if (after === undefined) return [];
  return rows
    .filter((row) => row.direction === "inbound" && arrivedAt(row) < arrivedAt(after))
    .map(({ id }) => id);
}

/** Whether we wrote in the conversation after this reply, such as from the mailbox itself. */
async function answeredAlready(
  { repository }: TaskContext,
  { threadId, messageId }: ReplyAt,
): Promise<boolean> {
  const rows = await repository.select(messages, { where: eq(messages.threadId, threadId) });
  const reply = rows.find(({ id }) => id === messageId);
  return rows.some(
    (row) =>
      reply !== undefined &&
      row.direction === "outbound" &&
      row.status === "sent" &&
      arrivedAt(row) > arrivedAt(reply),
  );
}

async function add(
  context: TaskContext,
  reply: ReplyAt,
  task: Pick<NewTask, "type" | "title" | "details" | "fields" | "dueAt" | "waitsFor" | "again">,
): Promise<CreatedTask> {
  const { messageId, threadId, mailboxId } = reply;
  await cancelTasks(context, await earlier(context, reply), "wrote_again");
  return await createTask(
    context,
    { userId: PRODUCT, mailboxIds: [mailboxId] },
    { ...task, threadId, messageId, cause: messageId },
    { by: "product" },
  );
}

/** The conversation's subject and who the reply is from, as people know them. */
async function namesOf({ repository }: TaskContext, { messageId, threadId }: ReplyAt) {
  const [[message], [thread]] = await Promise.all([
    repository.select(messages, { where: eq(messages.id, messageId), limit: 1 }),
    repository.select(threads, { where: eq(threads.id, threadId), limit: 1 }),
  ]);
  const contactId = thread?.contactId ?? null;
  const [contact] =
    contactId === null
      ? []
      : await repository.select(contacts, { where: eq(contacts.id, contactId), limit: 1 });
  return {
    from: contact?.name ?? message?.fromAddress ?? "a prospect",
    subject: thread?.subject ?? "",
  };
}

/** The type's own form with what the product asks of every reading. */
async function formFor(context: TaskContext, messageId: string, own: readonly TaskField[]) {
  const fields = formWithPerson(own);
  return (await formWithPromises(context, messageId, fields)) ?? [...fields];
}

/** Asks an agent to read the reply; one that may ask to stop is read first. */
export async function askToRead(
  context: TaskContext,
  reply: ReplyAt,
  { mayStop }: { mayStop: boolean },
): Promise<CreatedTask> {
  const { from, subject } = await namesOf(context, reply);
  const { content } = await typeOf(
    { db: context.runtime.db, repository: context.repository },
    READ_REPLY,
  );
  const minutes = mayStop ? TASK_POSSIBLE_STOP_MINUTES : TASK_READ_REPLY_MINUTES;
  return await add(context, reply, {
    type: READ_REPLY,
    title: `Read the reply from ${from}`,
    details: [
      `${from} replied to "${subject}". Say what the reply means.`,
      ...(mayStop ? ["It may ask not to be emailed again, so look for that first."] : []),
    ].join("\n"),
    fields: await formFor(context, reply.messageId, content.fields),
    dueAt: context.runtime.now() + minutes * MS_PER_MINUTE,
  });
}

const labelOf = (intent: string | null) =>
  Object.entries(REPLY_LABELS).find(([, each]) => each === intent)?.[0] ?? "Not known";

function readingOf({ summary, details, intent }: Row<typeof triageResults>): string[] {
  return [
    `Label: ${labelOf(intent)}.`,
    ...(summary === null ? [] : [`In short: ${summary}`]),
    ...(details?.wantsToSee === true ? ["They want to see something."] : []),
  ];
}

/** Whether the reply has an answer waiting, approved or on its way. */
async function hasAnswer({ repository }: TaskContext, { messageId }: ReplyAt): Promise<boolean> {
  const rows = await repository.select(drafts, {
    where: and(eq(drafts.messageId, messageId), ne(drafts.status, "discarded")),
    limit: 1,
  });
  return rows.length > 0;
}

/**
 * Asks an agent to answer the reply; null when we already did. One whose
 * answer was discarded, by a label since corrected, gets a new one (CR-221).
 */
export async function askToAnswer(
  context: TaskContext,
  reply: ReplyAt,
  { waitsFor }: Pick<NewTask, "waitsFor"> = {},
): Promise<CreatedTask | null> {
  if (await answeredAlready(context, reply)) return null;
  const [{ from, subject }, [read]] = await Promise.all([
    namesOf(context, reply),
    context.repository.select(triageResults, {
      where: eq(triageResults.messageId, reply.messageId),
      limit: 1,
    }),
  ]);
  return await add(context, reply, {
    type: ANSWER_REPLY,
    title: `Answer ${from}`,
    details: [
      `Answer the reply from ${from} to "${subject}".`,
      ...(read === undefined ? [] : readingOf(read)),
    ].join("\n"),
    dueAt: addWorkingHours(context.runtime.now(), TASK_ANSWER_REPLY_HOURS),
    waitsFor,
    again: !(await hasAnswer(context, reply)),
  });
}

/** Asks an agent for one short message to someone who showed interest and went quiet (CR-196). */
export async function askToNudge(context: TaskContext, reply: ReplyAt): Promise<CreatedTask> {
  const { from, subject } = await namesOf(context, reply);
  return await add(context, reply, {
    type: NUDGE_QUIET,
    title: `Nudge ${from}`,
    details: `${from} showed interest in "${subject}", got our answer and wrote nothing since. Write one short message that makes it easy to answer.`,
  });
}
