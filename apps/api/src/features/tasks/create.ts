/**
 * Adding a task (CR-185). The same work is listed once: the product makes a key of
 * its type, what it is about and why it exists, and asking again answers
 * the unfinished task, or a result younger than TASK_RESULT_REUSE_DAYS.
 */
import { TASK_RESULT_REUSE_DAYS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import {
  addedByProduct,
  priorityRank,
  UNFINISHED_TASK_STATUSES,
  type TaskField,
  type TaskPriority,
  type TaskRewrite,
} from "@ce/core/tasks";
import { MS_PER_DAY, MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  companies,
  contacts,
  desc,
  eq,
  gt,
  inArray,
  or,
  taskHistory,
  taskLinks,
  tasks,
  threads,
} from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { sha256Hex } from "../../workflows/research/fetch/cache.ts";
import { findTask, historyRow, isConflict, taskEvent } from "./change.ts";
import { type TaskContext, type TaskRow, type TaskViewer } from "./context.ts";
import { TASK_ERRORS } from "./errors.ts";
import { hurryAwaited, linkRows, mailboxWith, type WaitsFor } from "./links.ts";
import { dueOrderOf, raiseAt, ready, waitsForTasks, waitsUntil } from "./states.ts";
import { typeOf, type TaskType } from "./types/store.ts";
import { wakeNew } from "./work/wake.ts";

export interface NewTask {
  /** A type's id, or a starter type's key. */
  readonly type: string;
  readonly title: string;
  readonly details: string;
  /** A form of its own, in place of the type's. */
  readonly fields?: readonly TaskField[] | undefined;
  /** The draft it writes again; only the product names one. */
  readonly rewrite?: TaskRewrite | undefined;
  /** Tools it needs beside its type's. */
  readonly tools?: readonly string[] | undefined;
  readonly companyId?: string | undefined;
  readonly contactId?: string | undefined;
  readonly threadId?: string | undefined;
  /** The prospect's message it reads or answers; only the product names one. */
  readonly messageId?: string | undefined;
  /** The research run it belongs to; only the product names one. */
  readonly runId?: string | undefined;
  /** The type it suggests a change to, and the mailbox whose tasks it looks at; only the product names these. */
  readonly aboutTypeId?: string | undefined;
  readonly mailboxId?: string | undefined;
  /** The rule that adds it, the person it is for, and the time it may start; only rules name these. */
  readonly ruleId?: string | undefined;
  readonly assigneeId?: string | undefined;
  readonly startsAt?: number | undefined;
  /** What it exists for, such as the message that asked for it. */
  readonly cause?: string | undefined;
  readonly priority?: TaskPriority | undefined;
  readonly dueAt?: number | undefined;
  /** Whether a prospect will see the result. */
  readonly forProspect?: boolean | undefined;
  /** Tasks to wait for; it gets their results. */
  readonly waitsFor?: WaitsFor | undefined;
  /** Only a suggestion: a person says yes before it starts. */
  readonly suggest?: boolean | undefined;
  /** Do it again although a recent result exists. */
  readonly again?: boolean | undefined;
}

export interface CreatedTask {
  readonly task: TaskRow;
  /** Whether it was there already, so nothing was added. */
  readonly existing: boolean;
}

interface Subject {
  readonly companyId: string | null;
  readonly contactId: string | null;
  readonly threadId: string | null;
  mailboxId: string | null;
}

/** What the task is about, with the company of its person or conversation; each must be there to see. */
async function subjectOf(
  { repository }: TaskContext,
  viewer: TaskViewer,
  input: NewTask,
): Promise<Subject> {
  const unknown = (what: string) =>
    new AppError(TASK_ERRORS.subjectUnknown, { details: { unknown: what } });
  let { companyId = null, contactId = null } = input;
  let mailboxId: string | null = input.mailboxId ?? null;
  if (input.threadId !== undefined) {
    const [thread] = await repository.select(threads, {
      where: eq(threads.id, input.threadId),
      limit: 1,
    });
    if (thread === undefined || !viewer.mailboxIds.includes(thread.mailboxId))
      throw unknown("threadId");
    ({ mailboxId } = thread);
    contactId ??= thread.contactId;
    companyId ??= thread.companyId;
  }
  if (contactId !== null) {
    const [contact] = await repository.select(contacts, {
      where: eq(contacts.id, contactId),
      limit: 1,
    });
    if (contact === undefined) throw unknown("contactId");
    companyId ??= contact.companyId;
  }
  if (companyId !== null) {
    const [company] = await repository.select(companies, {
      where: eq(companies.id, companyId),
      limit: 1,
    });
    if (company === undefined) throw unknown("companyId");
  }
  return { companyId, contactId, threadId: input.threadId ?? null, mailboxId };
}

const plain = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** The same type, subject and cause make the same key; with no cause named, what it asks for is the cause. */
async function workKeyOf(type: TaskType, subject: Subject, input: NewTask): Promise<string> {
  const cause = input.cause ?? [plain(input.title), plain(input.details), input.fields ?? null];
  return await sha256Hex(
    JSON.stringify([type.id, subject.companyId, subject.contactId, subject.threadId, cause]),
  );
}

/** The same work, unfinished or done lately with the same form. */
async function sameWork(
  { repository, runtime }: TaskContext,
  workKey: string,
  type: TaskType,
  again: boolean,
): Promise<TaskRow | null> {
  const since = runtime.now() - TASK_RESULT_REUSE_DAYS * MS_PER_DAY;
  const reusable = and(
    eq(tasks.status, "done"),
    eq(tasks.typeVersion, type.version),
    gt(tasks.finishedAt, since),
  );
  const [row] = await repository.select(tasks, {
    where: and(
      eq(tasks.workKey, workKey),
      or(inArray(tasks.status, [...UNFINISHED_TASK_STATUSES]), again ? undefined : reusable),
    ),
    orderBy: [desc(tasks.createdAt)],
    limit: 1,
  });
  return row ?? null;
}

function rowOf(
  context: TaskContext,
  type: TaskType,
  subject: Subject,
  input: NewTask,
  by: { userId: string; agent: boolean; product: boolean; workKey: string },
): TaskRow {
  const { runtime, workspaceId } = context;
  const { content } = type;
  const now = runtime.now();
  const forProspect = input.forProspect ?? false;
  const order = {
    priority: priorityRank(input.priority ?? content.priority),
    priorityChosen: input.priority !== undefined,
    createdAt: now,
    dueAt: input.dueAt ?? null,
    tellLate: by.product && input.dueAt !== undefined,
  };
  const task: TaskRow = {
    workspaceId,
    updatedAt: now,
    id: runtime.newId("tsk"),
    typeId: type.id,
    typeVersion: type.version,
    title: input.title,
    details: input.details,
    fields: input.fields === undefined ? null : [...input.fields],
    rewrite: input.rewrite ?? null,
    tools: [...new Set([...content.tools, ...(input.tools ?? [])])],
    ...subject,
    messageId: input.messageId ?? null,
    runId: input.runId ?? null,
    aboutTypeId: input.aboutTypeId ?? null,
    ruleId: input.ruleId ?? null,
    askFirst: input.suggest ?? false,
    assigneeId: input.assigneeId ?? null,
    workKey: by.workKey,
    forProspect,
    needsApproval: content.approval === "always" || forProspect,
    holdMs: content.holdMinutes * MS_PER_MINUTE,
    small: content.small,
    paid: content.paid,
    status: "open",
    blockedReason: null,
    needsPerson: false,
    ...order,
    dueOrder: dueOrderOf(input.dueAt ?? null),
    attempt: 0,
    version: 1,
    changeId: runtime.newId("cor"),
    failures: 0,
    tries: 0,
    waits: 0,
    agentId: null,
    personId: null,
    lastAgentId: null,
    takeKey: null,
    takenAt: null,
    wakeAt: raiseAt(order),
    answers: {},
    agentNote: null,
    personNote: null,
    createdBy: by.userId,
    createdByAgent: by.agent,
    finishedAt: null,
  };
  if (input.waitsFor !== undefined) return { ...task, ...waitsForTasks(now) };
  return { ...task, ...(input.startsAt === undefined ? ready(task) : waitsUntil(input.startsAt)) };
}

export async function createTask(
  context: TaskContext,
  viewer: TaskViewer,
  input: NewTask,
  { by }: { by: "person" | "agent" | "rule" | "product" },
): Promise<CreatedTask> {
  const { runtime, repository, logger } = context;
  const type = await typeOf({ db: runtime.db, repository }, input.type);
  if (!type.on) throw new AppError(TASK_ERRORS.typeOff);
  if (by !== "product" && addedByProduct(type.key)) throw new AppError(TASK_ERRORS.addedByProduct);
  const subject = await subjectOf(context, viewer, input);
  const { waitsFor } = input;
  if (waitsFor !== undefined)
    subject.mailboxId = await mailboxWith(context, viewer, waitsFor.taskIds, subject.mailboxId);
  const workKey = await workKeyOf(type, subject, input);
  const again = input.again ?? false;
  const known = await sameWork(context, workKey, type, again);
  if (known !== null) return { task: known, existing: true };
  const task = rowOf(context, type, subject, input, {
    userId: viewer.userId,
    agent: by === "agent",
    product: by === "product",
    workKey,
  });
  const line = { kind: "created" as const, userId: viewer.userId };
  const uow = repository.unitOfWork();
  uow.add(repository.insert(tasks, task));
  uow.add(repository.insert(taskHistory, historyRow(task, line)));
  if (waitsFor !== undefined)
    uow.add(repository.insert(taskLinks, linkRows(task.id, waitsFor, runtime.now())));
  const event = taskEvent(context, task, { type: "task.created" }, line);
  try {
    await commitAndDispatch(runtime, uow, [event], logger);
  } catch (error) {
    // Someone else listed the same work at the same moment.
    const twin = isConflict(error) ? await sameWork(context, workKey, type, again) : null;
    if (twin === null) throw error;
    return { task: twin, existing: true };
  }
  if (waitsFor === undefined) return { task, existing: false };
  await hurryAwaited(context, task);
  await wakeNew(context, task);
  return { task: (await findTask(context, task.id, null)) ?? task, existing: false };
}
