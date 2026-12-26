/**
 * What a person can do with a task in each state (CR-185), as the API
 * allows it (`features/tasks/decide.ts`): the one action that moves it on,
 * the one beside it, and the rest under More.
 */
import type { Task, TaskAction } from "../queries.ts";
import type { TasksWord } from "./messages.ts";

/** A decision, writing the result oneself, editing the task, or adding one that waits for it. */
export type TaskStep = TaskAction | "finish" | "edit" | "follow";

export interface Choice {
  readonly step: TaskStep;
  readonly label: TasksWord;
}

export interface Choices {
  readonly primary: Choice | null;
  readonly secondary: Choice | null;
  readonly more: readonly Choice[];
}

const APPROVE: Choice = { step: "approve", label: "action.approve" };
const ASK_CHANGES: Choice = { step: "ask_changes", label: "action.ask_changes" };
const REJECT: Choice = { step: "reject", label: "action.reject" };
const CORRECT: Choice = { step: "finish", label: "action.correct" };
const FINISH: Choice = { step: "finish", label: "action.finish" };
const TAKE_OVER: Choice = { step: "do_it_myself", label: "action.do_it_myself" };
const TAKE_BACK: Choice = { step: "take_back", label: "action.take_back" };
const AGAIN: Choice = { step: "try_again", label: "action.try_again" };
const EDIT: Choice = { step: "edit", label: "action.edit" };
const FOLLOW: Choice = { step: "follow", label: "action.follow" };
const CANCEL: Choice = { step: "cancel", label: "action.cancel" };
const ACCEPT: Choice = { step: "accept", label: "action.accept" };
const DROP: Choice = { step: "cancel", label: "action.drop" };
const REOPEN: Choice = { step: "reopen", label: "action.reopen" };

function whenBlocked({ blockedReason }: Task): Choices {
  switch (blockedReason) {
    case "person":
      return { primary: FINISH, secondary: AGAIN, more: [EDIT, FOLLOW, CANCEL] };
    case "suggested":
      return { primary: ACCEPT, secondary: DROP, more: [EDIT, TAKE_OVER, FOLLOW] };
    case "not_yet":
      return {
        primary: null,
        secondary: { step: "try_again", label: "action.try_now" },
        more: [TAKE_OVER, EDIT, FOLLOW, CANCEL],
      };
    case "service_down":
      return {
        primary: null,
        secondary: { step: "try_again", label: "action.try_now" },
        more: [TAKE_OVER, FINISH, EDIT, FOLLOW, CANCEL],
      };
    case "waits_for_task":
      return {
        primary: null,
        secondary: { step: "try_again", label: "action.go_on" },
        more: [TAKE_OVER, FINISH, EDIT, FOLLOW, CANCEL],
      };
    case "info_missing":
      return {
        primary: { step: "try_again", label: "action.answer" },
        secondary: TAKE_OVER,
        more: [FINISH, EDIT, FOLLOW, CANCEL],
      };
    case "awaited_failed":
      return {
        primary: { step: "try_again", label: "action.go_on" },
        secondary: TAKE_OVER,
        more: [FINISH, EDIT, FOLLOW, CANCEL],
      };
    case "attempts_used":
    case "paid_unfinished":
    case null:
      return { primary: AGAIN, secondary: TAKE_OVER, more: [FINISH, EDIT, FOLLOW, CANCEL] };
  }
}

export function choicesFor(task: Task): Choices {
  switch (task.status) {
    case "review":
      return { primary: APPROVE, secondary: ASK_CHANGES, more: [CORRECT, FOLLOW, REJECT] };
    case "blocked":
      return whenBlocked(task);
    case "open":
      return { primary: null, secondary: TAKE_OVER, more: [FINISH, EDIT, FOLLOW, CANCEL] };
    case "taken":
      return { primary: null, secondary: TAKE_BACK, more: [TAKE_OVER, FOLLOW, CANCEL] };
    case "done":
    case "failed":
    case "cancelled":
      return { primary: null, secondary: REOPEN, more: [] };
  }
}

/** The decisions that ask for a note first, and whether it is needed. */
export const NOTES: Partial<Readonly<Record<TaskStep, { word: TasksWord; required: boolean }>>> = {
  ask_changes: { word: "note.ask_changes", required: true },
  reject: { word: "note.reject", required: true },
  try_again: { word: "note.try_again", required: false },
  reopen: { word: "note.reopen", required: false },
};

/**
 * What can be decided for many tasks at once (CR-237). A result that goes to
 * a prospect is read before it is approved, so it is approved on its own; and
 * a decision that asks for words is taken in the task.
 */
export const mayApproveTogether = (task: Task): boolean =>
  task.status === "review" && !task.forProspect;

const TRY_AGAIN: ReadonlySet<Task["blockedReason"]> = new Set([
  "person",
  "attempts_used",
  "paid_unfinished",
  "service_down",
  "not_yet",
]);
export const mayTryAgainTogether = (task: Task): boolean =>
  task.status === "blocked" && TRY_AGAIN.has(task.blockedReason);

export const mayCancel = (task: Task): boolean =>
  task.status === "open" || task.status === "taken" || task.status === "blocked";
