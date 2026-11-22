/** The words of a research batch (CR-121): why it stopped, and where each company stands. */

export const BATCH_STOP_REASONS = Object.freeze([
  "no_credits",
  "workspace_archived",
  "stopped_by_person",
  "persona_gone",
] as const);
export type BatchStopReason = (typeof BATCH_STOP_REASONS)[number];

export const ITEM_OUTCOMES = Object.freeze([
  "queued",
  "running",
  "researched",
  "failed",
  "skipped",
] as const);
export type ItemOutcome = (typeof ITEM_OUTCOMES)[number];
