/**
 * Where a person stands in a wizard (T-093, CR-114; board Patterns): each
 * step is done or not as the server says (a saved draft, a connected
 * mailbox), never as this browser remembers. A wizard resumes at its first
 * step not done; a step opens once every step before it is done, or
 * optional; done steps open again.
 */
export interface WizardStep<Id extends string> {
  id: Id;
  title: string;
  done: boolean;
  /** May be passed without being done; the wizard still stops at it when resuming. */
  optional?: boolean;
}

/** The first step not done; the last when every step is. */
export function resumeAt<Id extends string>(steps: readonly WizardStep<Id>[]): Id | undefined {
  return (steps.find((step) => !step.done) ?? steps.at(-1))?.id;
}

/** Whether `id` may be opened: every step before it is done or optional. */
export function canOpen<Id extends string>(steps: readonly WizardStep<Id>[], id: Id): boolean {
  const index = steps.findIndex((step) => step.id === id);
  if (index < 0) return false;
  return steps.slice(0, index).every((step) => step.done || step.optional === true);
}

/** The step's number, from 1. */
export function numberOf<Id extends string>(steps: readonly WizardStep<Id>[], id: Id): number {
  return steps.findIndex((step) => step.id === id) + 1;
}

export function stepAfter<Id extends string>(
  steps: readonly WizardStep<Id>[],
  id: Id,
): Id | undefined {
  return steps[numberOf(steps, id)]?.id;
}

export function stepBefore<Id extends string>(
  steps: readonly WizardStep<Id>[],
  id: Id,
): Id | undefined {
  const index = numberOf(steps, id) - 2;
  return index < 0 ? undefined : steps[index]?.id;
}
