/**
 * What the product answers an agent that works on tasks (CR-185): one code for
 * each thing that can happen, a plain sentence, and the one action to take
 * next. A code never changes meaning once released. An agent that meets a
 * code it does not know still knows what to do from `next_step`.
 */
export const NEXT_STEPS = Object.freeze({
  continue: "Carry on; it worked.",
  fix_and_resend: "Correct only the fields listed, then send them again.",
  wait_and_retry: "Send the same call again after the time given.",
  read_again: "Get the newest version first, because something changed.",
  take_next: "Leave this task and take another.",
  ask_person: "Tell the user what is needed, and take another task meanwhile.",
  stop: "Finish for now.",
} as const);
export type NextStep = keyof typeof NEXT_STEPS;

interface OutcomeDefinition {
  readonly ok: boolean;
  readonly next: NextStep;
  readonly message: string;
}

const outcome = (ok: boolean, next: NextStep, message: string): OutcomeDefinition =>
  Object.freeze({ ok, next, message });

export const TASK_OUTCOMES = Object.freeze({
  "task.taken": outcome(
    true,
    "continue",
    "The task is yours. Follow its guide and return its fields.",
  ),
  "task.held": outcome(true, "continue", "The hold on the task is renewed."),
  "task.saved": outcome(true, "continue", "The fields sent are saved. Send the rest, then finish."),
  "task.accepted": outcome(true, "take_next", "The result is accepted and the task is finished."),
  "task.waiting_for_approval": outcome(
    true,
    "take_next",
    "The result is accepted and waits for a person to approve it.",
  ),
  "task.already_accepted": outcome(
    true,
    "take_next",
    "This result was already accepted; nothing changed.",
  ),
  "task.given_back": outcome(true, "take_next", "The task is given back."),
  "task.none_ready": outcome(true, "stop", "No task is ready for you now."),
  "task.result_needs_fixing": outcome(false, "fix_and_resend", "Some fields need fixing."),
  "task.attempts_used": outcome(
    false,
    "take_next",
    "The task had its last try and now waits for a person.",
  ),
  "task.held_by_another": outcome(
    false,
    "take_next",
    "Your hold on this task ended and it is not yours now. Do not send this result again.",
  ),
  "task.cancelled": outcome(
    false,
    "take_next",
    "A person or a reply cancelled this task. Drop the work.",
  ),
  "task.subject_changed": outcome(
    false,
    "take_next",
    "The prospect wrote again, so this result no longer fits. A new task has the new message.",
  ),
  "task.not_found": outcome(false, "take_next", "There is no such task that you may see."),
  "task.too_many_held": outcome(
    false,
    "continue",
    "You already hold as many tasks as you may. Finish those first.",
  ),
  "task.workspace_full": outcome(
    false,
    "wait_and_retry",
    "The workspace's agents hold as many tasks as they may together.",
  ),
  "assistant.paused": outcome(
    false,
    "stop",
    "A person paused the work, or this agent failed too often.",
  ),
  "assistant.unknown": outcome(
    false,
    "take_next",
    "This agent number is not known here. Ask for a task without one to get a new number.",
  ),
  "assistant.slow_down": outcome(false, "wait_and_retry", "Too many calls in a minute."),
} as const);
export type TaskOutcomeCode = keyof typeof TASK_OUTCOMES;
