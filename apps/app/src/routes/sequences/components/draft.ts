/**
 * A sequence being edited: its name and steps as the form holds them, the
 * checks the API makes before saving (said here first, in words), and the
 * body the API takes. Follow-ups reply in the first email's thread, so only
 * the first step has a subject.
 */
import { SEQUENCE_STEP_DELAY_MAX_DAYS, SEQUENCE_STEPS_MAX } from "@ce/core/constants";
import type { MessageKey } from "../../../messages/index.ts";

export interface StepDraft {
  readonly delayDays: number;
  readonly subject: string;
  readonly body: string;
}

export interface SequenceDraft {
  readonly name: string;
  readonly steps: readonly StepDraft[];
}

export const EMPTY_DRAFT: SequenceDraft = {
  name: "",
  steps: [{ delayDays: 0, subject: "", body: "" }],
};

export function draftOf(sequence: {
  name: string;
  steps: readonly { delayDays: number; subject: string | null; body: string }[];
}): SequenceDraft {
  return {
    name: sequence.name,
    steps: sequence.steps.map((step) => ({
      delayDays: step.delayDays,
      subject: step.subject ?? "",
      body: step.body,
    })),
  };
}

/** What stops the draft being saved, by field, or an empty object. */
export function problemsOf(draft: SequenceDraft): Record<string, MessageKey> {
  const problems: Record<string, MessageKey> = {};
  if (draft.name.trim() === "") problems["name"] = "sequences.check.name";
  draft.steps.forEach((step, index) => {
    if (index === 0 && step.subject.trim() === "")
      problems["0.subject"] = "sequences.check.subject";
    if (/[\r\n]/.test(step.subject))
      problems[`${String(index)}.subject`] = "sequences.check.oneLine";
    if (step.body.trim() === "") problems[`${String(index)}.body`] = "sequences.check.body";
    if (
      !Number.isInteger(step.delayDays) ||
      step.delayDays < 0 ||
      step.delayDays > SEQUENCE_STEP_DELAY_MAX_DAYS
    )
      problems[`${String(index)}.delay`] = "sequences.check.delay";
  });
  return problems;
}

/** A new follow-up: it waits as long as the step before it, at least a day. */
export function newStep(draft: SequenceDraft): StepDraft {
  const before = draft.steps[draft.steps.length - 1]?.delayDays ?? 1;
  return { delayDays: Math.max(before, 1), subject: "", body: "" };
}

export function canAddStep(draft: SequenceDraft): boolean {
  return draft.steps.length < SEQUENCE_STEPS_MAX;
}

/** The body `createSequence` and `saveSequenceVersion` take. */
export function bodyOf(draft: SequenceDraft) {
  return {
    name: draft.name.trim(),
    steps: draft.steps.map((step, index) => ({
      delayDays: step.delayDays,
      subject: index === 0 ? step.subject.trim() : null,
      body: step.body,
    })),
  };
}
