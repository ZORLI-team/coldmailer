/**
 * Changing a task (CR-185). Every change goes through `commitChange`: the
 * task, its history line and its events in one batch. The update asks for
 * the version it read and the history's key is (task, version), so of two
 * changes at once the later one fails whole; `retrying` reads again and
 * decides anew.
 */
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import {
  isUnfinished,
  type TaskAnswers,
  type TaskBlockReason,
  type TaskHistoryKind,
} from "@ce/core/tasks";
import {
  and,
  eq,
  inJsonList,
  isNull,
  or,
  taskHistory,
  taskLinks,
  tasks,
  type ScopedQuery,
} from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { Condition, TaskContext, TaskRow, TaskViewer } from "./context.ts";
import { TASK_ERRORS } from "./errors.ts";

/** Reads and decides anew at most this often when others change the same task. */
const ROUNDS = 5;
const SYSTEM_ACTOR = "system";

/** One line of history: what happened, who did it, and why. */
export interface HistoryLine {
  readonly kind: TaskHistoryKind;
  readonly agentId?: string | null;
  readonly userId?: string | null;
  readonly note?: string | null;
  readonly failed?: boolean;
  readonly answers?: TaskAnswers;
  readonly data?: Record<string, string | number | string[]>;
}

export type TaskEventName =
  | {
      readonly type:
        "task.created" | "task.finished" | "task.failed" | "task.cancelled" | "task.late";
    }
  | {
      readonly type: "task.blocked";
      readonly reason: TaskBlockReason;
      readonly needsPerson: boolean;
    };

export type TaskChanges = Partial<Omit<TaskRow, "id" | "version" | "changeId" | "workspaceId">>;

export function historyRow(task: TaskRow, line: HistoryLine) {
  return {
    taskId: task.id,
    version: task.version,
    kind: line.kind,
    typeId: task.typeId,
    mailboxId: task.mailboxId,
    attempt: task.attempt,
    agentId: line.agentId ?? null,
    userId: line.userId ?? null,
    note: line.note ?? null,
    failed: line.failed ?? false,
    answers: line.answers ?? null,
    data: line.data ?? null,
  };
}

/** The event `event` of `task`: ids and codes, never what the task says. */
export function taskEvent(
  { runtime, workspaceId, correlationId }: TaskContext,
  task: TaskRow,
  event: TaskEventName,
  line: HistoryLine,
) {
  const context = {
    workspaceId,
    subject: `task:${task.id}`,
    actor: line.userId ?? line.agentId ?? SYSTEM_ACTOR,
    correlationId: correlationId as Id<"cor">,
    causationId: null,
  };
  const ids = {
    taskId: task.id,
    typeId: task.typeId,
    companyId: task.companyId,
    contactId: task.contactId,
    threadId: task.threadId,
  };
  const made = { newId: runtime.newId, now: runtime.now };
  return event.type === "task.blocked"
    ? createEvent(
        getEvent(event.type),
        { ...context, payload: { ...ids, reason: event.reason, needsPerson: event.needsPerson } },
        made,
      )
    : createEvent(getEvent(event.type), { ...context, payload: ids }, made);
}

/** Makes the tasks that wait for `taskId` due, so that they are looked at again (`links.ts`). */
function wakeWaiting({ repository, runtime }: TaskContext, taskId: string): ScopedQuery<unknown> {
  const link = and(eq(taskLinks.taskId, tasks.id), eq(taskLinks.waitsForId, taskId));
  return repository.update(
    tasks,
    { wakeAt: runtime.now() },
    and(
      eq(tasks.status, "blocked"),
      eq(tasks.blockedReason, "waits_for_task"),
      repository.exists(taskLinks, link),
    ),
  );
}

/** Changes `task`, as it was read, with one line of history; answers it as it is now. */
export async function commitChange(
  context: TaskContext,
  task: TaskRow,
  changes: TaskChanges,
  line: HistoryLine,
  also: { event?: TaskEventName; queries?: readonly ScopedQuery<unknown>[] } = {},
): Promise<TaskRow> {
  const { repository, runtime, logger } = context;
  const next: TaskRow = {
    ...task,
    ...changes,
    version: task.version + 1,
    changeId: runtime.newId("cor"),
    updatedAt: runtime.now(),
  };
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      tasks,
      { ...changes, version: next.version, changeId: next.changeId },
      and(eq(tasks.id, task.id), eq(tasks.version, task.version)),
    ),
  );
  uow.add(repository.insert(taskHistory, historyRow(next, line)));
  for (const query of also.queries ?? []) uow.add(query);
  if (!isUnfinished(next.status)) uow.add(wakeWaiting(context, task.id));
  const events = also.event === undefined ? [] : [taskEvent(context, next, also.event, line)];
  await commitAndDispatch(runtime, uow, events, logger);
  return next;
}

/** The task, if `viewer` may see it; every task with no viewer (the product itself). */
export async function findTask(
  { repository }: Pick<TaskContext, "repository">,
  id: string,
  viewer: TaskViewer | null,
): Promise<TaskRow | null> {
  const visible = viewer === null ? undefined : visibleTo(viewer);
  const [row] = await repository.select(tasks, {
    where: and(eq(tasks.id, id), visible),
    limit: 1,
  });
  return row ?? null;
}

/** The tasks `viewer` may see: none that use mail of a mailbox closed to them. */
export function visibleTo({ mailboxIds }: TaskViewer) {
  return or(isNull(tasks.mailboxId), inJsonList(tasks.mailboxId, mailboxIds));
}

/** Whether any task matches. */
export async function anyTask(
  { repository }: Pick<TaskContext, "repository">,
  where: Condition | undefined,
): Promise<boolean> {
  return (await repository.select(tasks, { where, limit: 1 })).length > 0;
}

export const isConflict = (error: unknown): boolean =>
  isAppError(error) && error.code === CORE_ERRORS.conflict.code;

/** Reads the task, decides and commits; when another change came between, does so again. */
export async function retrying<Result>(
  context: TaskContext,
  id: string,
  viewer: TaskViewer | null,
  decide: (task: TaskRow) => Promise<Result>,
): Promise<Result> {
  let task = await findTask(context, id, viewer);
  for (let round = 1; ; round += 1) {
    if (task === null) throw new AppError(TASK_ERRORS.notFound);
    try {
      return await decide(task);
    } catch (error) {
      if (!isConflict(error) || round >= ROUNDS) throw error;
      const { version }: TaskRow = task;
      task = await findTask(context, id, viewer);
      // Nobody changed it, so the clash is with another row, and asking again would not help.
      if (task?.version === version) throw error;
    }
  }
}
