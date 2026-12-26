/**
 * The states a task moves through (CR-185), as the columns each one sets, so
 * that no state keeps a leftover of the one before: an open task has no
 * holder, a finished one never wakes.
 */
import {
  TASK_FIRST_RETRY_MINUTES,
  TASK_LAST_RETRY_MINUTES,
  TASK_LOW_RAISE_DAYS,
  TASK_SECOND_RETRY_MINUTES,
} from "@ce/core/constants";
import { priorityRank, type TaskBlockReason } from "@ce/core/tasks";
import { MS_PER_DAY, MS_PER_MINUTE } from "@ce/core/time";
import type { TaskChanges } from "./change.ts";
import { type TaskRow } from "./context.ts";

const LOW = priorityRank("low");
/** Due order of a task with no due time: after every task that has one. */
export const NO_DUE = Number.MAX_SAFE_INTEGER;
const RETRY_MINUTES = [
  TASK_FIRST_RETRY_MINUTES,
  TASK_SECOND_RETRY_MINUTES,
  TASK_LAST_RETRY_MINUTES,
] as const;

const FREE = { agentId: null, personId: null, takenAt: null, blockedReason: null } as const;

/** When its lateness is told; null when it is not, or was already. */
export const lateAt = (task: Pick<TaskRow, "dueAt" | "tellLate">): number | null =>
  task.tellLate ? task.dueAt : null;

/**
 * When something happens to an open task by itself: one that is told of when
 * late, at its due time; a Low one moves up, once, unless a person chose Low.
 */
export function raiseAt(
  task: Pick<TaskRow, "priority" | "priorityChosen" | "createdAt" | "dueAt" | "tellLate">,
): number | null {
  const late = lateAt(task);
  if (late !== null) return late;
  return task.priority === LOW && !task.priorityChosen
    ? task.createdAt + TASK_LOW_RAISE_DAYS * MS_PER_DAY
    : null;
}

/** Free for any agent. `lastAgentId` stays only when that agent may still come back with its result. */
export function opened(task: TaskRow, { sameAgentMayReturn = false } = {}): TaskChanges {
  return {
    ...FREE,
    status: "open",
    needsPerson: false,
    wakeAt: raiseAt(task),
    finishedAt: null,
    ...(sameAgentMayReturn ? {} : { lastAgentId: null }),
  };
}

/** Held by `agentId` until its hold ends. */
export function held(task: TaskRow, agentId: string, now: number): TaskChanges {
  return {
    ...FREE,
    status: "taken",
    needsPerson: false,
    agentId,
    lastAgentId: agentId,
    takenAt: task.takenAt ?? now,
    wakeAt: now + task.holdMs,
  };
}

/** Standing still until a person acts. */
export function waitsForPerson(reason: TaskBlockReason): TaskChanges {
  return { ...FREE, status: "blocked", blockedReason: reason, needsPerson: true, wakeAt: null };
}

/**
 * Where a task goes when nothing holds it up any more: a suggestion waits
 * for a person's yes, one meant for a person is theirs, any other is open.
 */
export function ready(task: TaskRow): TaskChanges {
  if (task.askFirst) return waitsForPerson("suggested");
  return task.assigneeId === null
    ? opened(task)
    : { ...waitsForPerson("person"), personId: task.assigneeId };
}

/** Waiting for a website or service, longer each time; after the last wait, for a person. */
export function waitsForService(task: TaskRow, now: number): TaskChanges {
  const minutes = RETRY_MINUTES[task.waits];
  if (minutes === undefined) return { ...waitsForPerson("service_down"), lastAgentId: null };
  return {
    ...FREE,
    status: "blocked",
    blockedReason: "service_down",
    needsPerson: false,
    lastAgentId: null,
    waits: task.waits + 1,
    wakeAt: now + minutes * MS_PER_MINUTE,
  };
}

/** Waiting for other tasks; due at once, so that what they are is looked at (`links.ts`). */
export function waitsForTasks(now: number) {
  return { status: "blocked", blockedReason: "waits_for_task", wakeAt: now } as const;
}

/** Not to be started before `at`; then it is looked at whether it is still needed (`wake.ts`). */
export function waitsUntil(at: number) {
  return { status: "blocked", blockedReason: "not_yet", wakeAt: at } as const;
}

/** The result is in: approved or needing no approval, or waiting for it. */
export function handedIn(task: TaskRow, now: number): TaskChanges {
  return task.needsApproval
    ? { ...FREE, status: "review", needsPerson: true, wakeAt: null, finishedAt: null }
    : ended("done", now);
}

export function ended(status: "done" | "failed" | "cancelled", now: number): TaskChanges {
  return { ...FREE, status, needsPerson: false, wakeAt: null, finishedAt: now };
}

export const dueOrderOf = (dueAt: number | null): number => dueAt ?? NO_DUE;
