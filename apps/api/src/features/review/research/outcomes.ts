/**
 * The words of a research batch (CR-121): why it stopped, and where each company
 * stands. `replaced`: how its run ended was not saved (a batch from before
 * CR-179) and the company was researched again since.
 */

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
  "replaced",
] as const);
export type ItemOutcome = (typeof ITEM_OUTCOMES)[number];
