/**
 * The fixed words of the task system (CR-185): what state a task is in, why
 * it is held up, how urgent it is, and what its history can say.
 */
import { z } from "zod";
import {
  TASK_DETAILS_MAX_CHARACTERS,
  TASK_HOLD_MAX_MINUTES,
  TASK_LABEL_MAX_CHARACTERS,
  TASK_NOTE_MAX_CHARACTERS,
  TASK_TOOLS_MAX,
} from "../constants/index.ts";
import { taskFormSchema } from "./form.ts";

export const TASK_STATUSES = Object.freeze([
  "open",
  "taken",
  "blocked",
  "review",
  "done",
  "failed",
  "cancelled",
] as const);
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** The statuses in which the same work may not be listed twice. */
export const UNFINISHED_TASK_STATUSES = Object.freeze([
  "open",
  "taken",
  "blocked",
  "review",
] as const satisfies readonly TaskStatus[]);

export const isUnfinished = (status: TaskStatus): boolean =>
  (UNFINISHED_TASK_STATUSES as readonly TaskStatus[]).includes(status);

/**
 * Why a task is blocked. All but `service_down`, `waits_for_task` and
 * `not_yet` wait for a person.
 */
export const TASK_BLOCK_REASONS = Object.freeze([
  "service_down",
  "info_missing",
  "attempts_used",
  "paid_unfinished",
  "person",
  "waits_for_task",
  "awaited_failed",
  /** A rule or an agent proposed it, and a person has not said yes. */
  "suggested",
  /** It starts at a later time, if the prospect has not answered by then. */
  "not_yet",
] as const);
export type TaskBlockReason = (typeof TASK_BLOCK_REASONS)[number];

/** What a task does when one it waits for is rejected or cancelled. */
export const TASK_IF_AWAITED_FAILS = Object.freeze(["ask_person", "go_on", "cancel"] as const);
export type TaskIfAwaitedFails = (typeof TASK_IF_AWAITED_FAILS)[number];

/** Why the product cancelled a task by itself, in its history. */
export const TASK_CANCEL_REASONS = Object.freeze([
  "wrote_again",
  "labelled",
  "answered",
  "no_more_mail",
  "they_answered",
  "researched_again",
  /** A person asked for the same draft to be written again, in other words. */
  "asked_again",
  /** What it looked for was settled or taken back by a person (CR-255). */
  "not_needed",
] as const);
export type TaskCancelReason = (typeof TASK_CANCEL_REASONS)[number];

/** Why an agent gives a task back. */
export const TASK_GIVE_BACK_REASONS = Object.freeze([
  "tool_missing",
  "service_down",
  "info_missing",
  "cannot_do",
] as const);
export type TaskGiveBackReason = (typeof TASK_GIVE_BACK_REASONS)[number];

/** Most urgent first; the place in this list is what a task is sorted by. `top` is a person's choice. */
export const TASK_PRIORITIES = Object.freeze(["top", "urgent", "high", "normal", "low"] as const);
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const priorityRank = (priority: TaskPriority): number => TASK_PRIORITIES.indexOf(priority);
export const priorityOf = (rank: number): TaskPriority => TASK_PRIORITIES[rank] ?? "normal";

/** One line of a task's history for each change; a sign of life is not a change. */
export const TASK_HISTORY_KINDS = Object.freeze([
  "created",
  "taken",
  "resumed",
  "saved",
  "needs_fixing",
  "submitted",
  "given_back",
  "hold_ended",
  "blocked",
  "reopened",
  "raised",
  "hurried",
  "ready",
  "late",
  "suggested",
  "accepted",
  "changed",
  "taken_over",
  "taken_back",
  "approved",
  "changes_asked",
  "rejected",
  "finished",
  "cancelled",
] as const);
export type TaskHistoryKind = (typeof TASK_HISTORY_KINDS)[number];

/** Whether a person approves the result: always, only when a prospect will see it, or never. */
export const TASK_APPROVALS = Object.freeze(["always", "if_shared", "never"] as const);
export type TaskApproval = (typeof TASK_APPROVALS)[number];

const label = z.string().trim().min(1).max(TASK_LABEL_MAX_CHARACTERS);

/** What tools a task needs, or an agent has, as short lower-case names. */
export const taskToolsSchema = z.array(label.toLowerCase()).max(TASK_TOOLS_MAX);

/** One version of a task type: everything a workspace can change about it. */
export const taskTypeContentSchema = z.strictObject({
  name: label,
  description: z.string().trim().max(TASK_NOTE_MAX_CHARACTERS),
  /** How to do it, step by step: the agent follows it. */
  guide: z.string().trim().min(1).max(TASK_DETAILS_MAX_CHARACTERS),
  fields: taskFormSchema,
  tools: taskToolsSchema,
  approval: z.enum(TASK_APPROVALS),
  priority: z.enum(TASK_PRIORITIES).exclude(["top"]),
  holdMinutes: z.number().int().positive().max(TASK_HOLD_MAX_MINUTES),
  /** It spends money or credits, so a half-done attempt goes to a person, not to the next agent. */
  paid: z.boolean(),
  /** Small enough for an agent to hold several at once. */
  small: z.boolean(),
});
export type TaskTypeContent = z.output<typeof taskTypeContentSchema>;
