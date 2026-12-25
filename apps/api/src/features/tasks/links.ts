/**
 * Tasks that wait for other tasks (CR-185). The links are made with the
 * task and only point at tasks already there, so two can never wait for each
 * other. When a task ends, its own batch makes those that wait for it due
 * (`change.ts`), and `settle` decides anew from what is stored: go on, keep
 * waiting, ask a person or stop. Nothing depends on an event arriving.
 */
import { TASK_CHAIN_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import {
  isUnfinished,
  priorityRank,
  UNFINISHED_TASK_STATUSES,
  type TaskIfAwaitedFails,
} from "@ce/core/tasks";
import { MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  asc,
  eq,
  inArray,
  inJsonList,
  lessThan,
  not,
  taskLinks,
  tasks,
  type Row,
} from "@ce/db";
import { commitChange, retrying, visibleTo } from "./change.ts";
import { type TaskContext, type TaskRow, type TaskViewer } from "./context.ts";
import { TASK_ERRORS } from "./errors.ts";
import { dueOrderOf, ended, lateAt, raiseAt, ready, waitsForPerson } from "./states.ts";

type Reading = Pick<TaskContext, "repository">;
export type LinkRow = Row<typeof taskLinks>;

export interface WaitsFor {
  readonly taskIds: readonly string[];
  readonly ifItFails: TaskIfAwaitedFails;
  /** Goes on without the results after this long; left out, it waits as long as it takes. */
  readonly goOnAfterMinutes?: number | undefined;
}

/** A task that another waits for, with what happens if it fails. */
export interface Awaited {
  readonly link: LinkRow;
  readonly task: TaskRow;
}

/** What each of these tasks waits for or waited for, by its id, oldest first. */
export async function awaitedBy(
  { repository }: Reading,
  taskIds: readonly string[],
): Promise<Map<string, Awaited[]>> {
  const found = new Map<string, Awaited[]>();
  if (taskIds.length === 0) return found;
  const links = await repository.select(taskLinks, {
    where: inJsonList(taskLinks.taskId, taskIds),
  });
  if (links.length === 0) return found;
  const rows = await repository.select(tasks, {
    where: inJsonList(tasks.id, [...new Set(links.map(({ waitsForId }) => waitsForId))]),
    orderBy: [asc(tasks.createdAt), asc(tasks.id)],
  });
  for (const task of rows)
    for (const link of links.filter(({ waitsForId }) => waitsForId === task.id))
      found.set(link.taskId, [...(found.get(link.taskId) ?? []), { link, task }]);
  return found;
}

/** The tasks that wait or waited for `taskId`, as far as `viewer` may see them. */
export async function waitingFor(
  { repository }: Reading,
  taskId: string,
  viewer: TaskViewer,
): Promise<TaskRow[]> {
  const theirs = and(eq(taskLinks.taskId, tasks.id), eq(taskLinks.waitsForId, taskId));
  return await repository.select(tasks, {
    where: and(repository.exists(taskLinks, theirs), visibleTo(viewer)),
    orderBy: [asc(tasks.createdAt), asc(tasks.id)],
  });
}

/** Refuses a chain longer than TASK_CHAIN_MAX, the new task counted. */
async function checkChain({ repository }: Reading, awaited: readonly string[]): Promise<void> {
  let level = [...awaited];
  for (let length = 2; level.length > 0; length += 1) {
    if (length > TASK_CHAIN_MAX) throw new AppError(TASK_ERRORS.chainTooLong);
    const links = await repository.select(taskLinks, {
      where: inJsonList(taskLinks.taskId, level),
    });
    level = [...new Set(links.map(({ waitsForId }) => waitsForId))];
  }
}

/**
 * Checks the tasks a new one is to wait for, each there for `viewer` to see,
 * and answers its mailbox: they may use the mail of one mailbox at most,
 * which the new task takes over, as it gets their results.
 */
export async function mailboxWith(
  { repository }: Reading,
  viewer: TaskViewer,
  taskIds: readonly string[],
  mailboxId: string | null,
): Promise<string | null> {
  const wanted = [...new Set(taskIds)];
  const rows = await repository.select(tasks, {
    where: and(inJsonList(tasks.id, wanted), visibleTo(viewer)),
  });
  if (rows.length < wanted.length)
    throw new AppError(TASK_ERRORS.subjectUnknown, { details: { unknown: "waitsFor" } });
  await checkChain({ repository }, wanted);
  const mailboxes = new Set([mailboxId, ...rows.map((row) => row.mailboxId)]);
  mailboxes.delete(null);
  if (mailboxes.size > 1) throw new AppError(TASK_ERRORS.waitsForOtherMail);
  return [...mailboxes][0] ?? null;
}

/** The rows that link the new task `taskId` to those it waits for. */
export const linkRows = (taskId: string, waitsFor: WaitsFor, now: number) =>
  [...new Set(waitsFor.taskIds)].map((waitsForId) => ({
    taskId,
    waitsForId,
    ifItFails: waitsFor.ifItFails,
    goOnAt:
      waitsFor.goOnAfterMinutes === undefined
        ? null
        : now + waitsFor.goOnAfterMinutes * MS_PER_MINUTE,
  }));

const HIGHEST_PASSED_ON = priorityRank("urgent");

/** Moves what `task` waits for up to its own urgency and due time, all the way down the chain. */
export async function hurryAwaited(context: TaskContext, task: TaskRow): Promise<void> {
  const awaited = (await awaitedBy(context, [task.id])).get(task.id) ?? [];
  for (const { task: before } of awaited)
    await retrying(context, before.id, null, async (current) => {
      if (!isUnfinished(current.status)) return;
      // `top` is a person's own word, so it does not spread.
      const wanted = Math.max(task.priority, HIGHEST_PASSED_ON);
      const priority = current.priorityChosen
        ? current.priority
        : Math.min(current.priority, wanted);
      const dueOrder = Math.min(current.dueOrder, task.dueOrder);
      if (priority === current.priority && dueOrder === current.dueOrder) return;
      const dueAt = dueOrder === current.dueOrder ? current.dueAt : task.dueAt;
      const moved = { ...current, priority, dueAt, dueOrder: dueOrderOf(dueAt) };
      const next = await commitChange(
        context,
        current,
        {
          priority,
          dueAt,
          dueOrder: moved.dueOrder,
          ...(current.status === "open" ? { wakeAt: raiseAt(moved) } : {}),
        },
        { kind: "hurried", data: { for: task.id } },
      );
      await hurryAwaited(context, next);
    });
}

/**
 * What a waiting task does now. It is due when it is made, when one it
 * waits for ends, and when it is to go on without the rest.
 */
export async function settle(context: TaskContext, task: TaskRow): Promise<void> {
  const { repository, runtime } = context;
  const now = runtime.now();
  const awaited = (await awaitedBy(context, [task.id])).get(task.id) ?? [];
  const broken = awaited.filter(
    ({ task: { status } }) => status === "failed" || status === "cancelled",
  );
  const does = (choice: TaskIfAwaitedFails) => broken.some(({ link }) => link.ifItFails === choice);
  const names = (list: readonly Awaited[]) => list.map(({ task: { id } }) => id);
  if (does("cancel")) {
    await commitChange(
      context,
      task,
      ended("cancelled", now),
      { kind: "cancelled", data: { without: names(broken) } },
      { event: { type: "task.cancelled" } },
    );
    return;
  }
  if (does("ask_person")) {
    const reason = "awaited_failed";
    await commitChange(
      context,
      task,
      waitsForPerson(reason),
      { kind: "blocked", data: { without: names(broken) } },
      { event: { type: "task.blocked", reason, needsPerson: true } },
    );
    return;
  }
  const missing = awaited.filter(({ task: { status } }) => isUnfinished(status));
  const goOnAt = Math.min(...missing.map(({ link }) => link.goOnAt ?? Number.POSITIVE_INFINITY));
  if (missing.length > 0 && goOnAt > now) {
    // Only while they are all unfinished: when one ended since it was read, the task stays due.
    const unfinished = and(
      inJsonList(tasks.id, names(missing)),
      inArray(tasks.status, [...UNFINISHED_TASK_STATUSES]),
    );
    const wakeAt = Math.min(goOnAt, lateAt(task) ?? Number.POSITIVE_INFINITY);
    await repository.update(
      tasks,
      { wakeAt: Number.isFinite(wakeAt) ? wakeAt : null },
      and(
        eq(tasks.id, task.id),
        eq(tasks.version, task.version),
        not(lessThan(repository.count(tasks, unfinished), missing.length)),
      ),
    );
    return;
  }
  const without = names([...missing, ...broken]);
  await commitChange(context, task, ready(task), {
    kind: task.askFirst ? "suggested" : "ready",
    ...(without.length === 0 ? {} : { data: { without } }),
  });
}
