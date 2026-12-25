/**
 * What the product does with a task by itself when its time comes (CR-185): a hold
 * that ended opens it again, or sends it to a person after the last failed
 * attempt or when paid work may be half done; a wait for a website is over;
 * a Low task moves up, once; work on a reply is late; a task that waits for
 * others is looked at again. Run every minute for all workspaces, and for one
 * workspace when an agent asks for work and none is ready.
 */
import { TASK_FAILURES_MAX, TASK_SWEEP_BATCH, TASK_WAKE_ON_TAKE } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import { priorityRank, type TaskCancelReason } from "@ce/core/tasks";
import type { Logger } from "@ce/core/logger";
import { MS_PER_DAY } from "@ce/core/time";
import { and, asc, eq, lte, tasks } from "@ce/db";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";
import { commitChange, isConflict, type TaskChanges } from "../change.ts";
import { type TaskContext, type TaskRow } from "../context.ts";
import { settle } from "../links.ts";
import { answeredSince } from "../rules/answered.ts";
import { ended, opened, raiseAt, ready, waitsForPerson } from "../states.ts";
import { countFailure, pauseIfFailing } from "./agents.ts";
import { blockedEvent } from "./giveback.ts";

/** The hold ended with no sign of life: a failed attempt. */
async function holdEnded(context: TaskContext, task: TaskRow): Promise<void> {
  const failures = task.failures + 1;
  const { agentId } = task;
  // Something may have been made and paid for with no link saved, so a person looks first.
  const unsaved = task.paid && Object.keys(task.answers).length === 0;
  const state: TaskChanges = unsaved
    ? waitsForPerson("paid_unfinished")
    : failures >= TASK_FAILURES_MAX
      ? { ...waitsForPerson("attempts_used"), lastAgentId: null }
      : opened(task, { sameAgentMayReturn: true });
  await commitChange(
    context,
    task,
    { ...state, failures },
    { kind: "hold_ended", agentId, failed: true },
    {
      ...blockedEvent(state),
      queries: agentId === null ? [] : [countFailure(context, agentId)],
    },
  );
  if (agentId !== null) await pauseIfFailing(context, agentId, task.typeId);
}

/**
 * Nobody did it in time. It goes on as it was; `task.late` tells the
 * mailbox's owner and puts the workspace's holding reply up for approval.
 */
async function tellLate(context: TaskContext, task: TaskRow): Promise<void> {
  const told = { ...task, tellLate: false };
  const waits = task.status !== "open";
  const wakeAt = waits ? context.runtime.now() : raiseAt(told);
  const next = await commitChange(
    context,
    task,
    { tellLate: false, wakeAt },
    { kind: "late" },
    { event: { type: "task.late" } },
  );
  if (waits) await settle(context, next);
}

/** Its time came: it starts, unless the prospect answered since it was added. */
async function startNow(context: TaskContext, task: TaskRow): Promise<void> {
  if (await answeredSince(context, task.contactId, task.createdAt)) {
    const why: TaskCancelReason = "they_answered";
    await commitChange(
      context,
      task,
      ended("cancelled", context.runtime.now()),
      { kind: "cancelled", data: { why } },
      { event: { type: "task.cancelled" } },
    );
    return;
  }
  const state = ready(task);
  const kind = task.askFirst ? "suggested" : "ready";
  await commitChange(context, task, state, { kind }, blockedEvent(state));
}

async function wake(context: TaskContext, task: TaskRow): Promise<void> {
  if (task.status === "taken") {
    await holdEnded(context, task);
    return;
  }
  const late = task.tellLate && task.dueAt !== null && task.dueAt <= context.runtime.now();
  if (late && (task.status === "open" || task.blockedReason === "waits_for_task")) {
    await tellLate(context, task);
    return;
  }
  if (task.blockedReason === "waits_for_task") {
    await settle(context, task);
    return;
  }
  if (task.blockedReason === "not_yet") {
    await startNow(context, task);
    return;
  }
  if (task.status === "blocked") {
    await commitChange(context, task, opened(task), { kind: "reopened" });
    return;
  }
  const raised = task.status === "open" ? { priority: priorityRank("normal") } : {};
  await commitChange(context, task, { ...raised, wakeAt: null }, { kind: "raised" });
}

/** Wakes the tasks given; one that another call woke, or whose agent just spoke, is left. */
async function wakeAll(context: TaskContext, due: readonly TaskRow[]): Promise<number> {
  let woken = 0;
  for (const task of due) {
    try {
      await wake(context, task);
      woken += 1;
    } catch (error) {
      if (!isConflict(error)) throw error;
    }
  }
  return woken;
}

const dueAt = (now: number) => lte(tasks.wakeAt, now);

/** Looks at a new task that waits for others at once: they may be done already. */
export async function wakeNew(context: TaskContext, task: TaskRow): Promise<void> {
  await wakeAll(context, [task]);
}

/** The due tasks of one workspace, at most TASK_WAKE_ON_TAKE; answers how many woke. */
export async function wakeDue(context: TaskContext): Promise<number> {
  const due = await context.repository.select(tasks, {
    where: dueAt(context.runtime.now()),
    orderBy: [asc(tasks.wakeAt)],
    limit: TASK_WAKE_ON_TAKE,
  });
  return await wakeAll(context, due);
}

async function wakeOne(
  runtime: EventRuntime,
  logger: Logger,
  due: { id: string; workspaceId: string },
): Promise<number> {
  const workspaceId = parseId(due.workspaceId, "ws");
  const repository = runtime.db.forWorkspace(workspaceId);
  const one = and(eq(tasks.id, due.id), dueAt(runtime.now()));
  if (!(await isWorkspaceActive(runtime.db, workspaceId))) {
    // An archived workspace's tasks stand still; looked at once a day in case it comes back.
    await repository.update(tasks, { wakeAt: runtime.now() + MS_PER_DAY }, one);
    return 0;
  }
  const correlationId = runtime.newId("cor");
  const context = { runtime, repository, workspaceId, correlationId, logger };
  return await wakeAll(context, await repository.select(tasks, { where: one, limit: 1 }));
}

/** The every-minute job; answers how many tasks it woke. */
export async function wakeTasks(runtime: EventRuntime, logger: Logger): Promise<number> {
  let woken = 0;
  for (const { id, workspaceId } of await runtime.tasks.due(runtime.now(), TASK_SWEEP_BATCH)) {
    if (workspaceId === null) continue;
    try {
      woken += await wakeOne(runtime, logger, { id, workspaceId });
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.error("task not woken", { taskId: id, code, kind });
    }
  }
  if (woken > 0) logger.info("tasks woken", { woken });
  return woken;
}
