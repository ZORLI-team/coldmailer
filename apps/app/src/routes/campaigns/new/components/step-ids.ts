/** The new campaign wizard's steps, in order (T-093): small, so the route's search check can use them. */
export const STEP_IDS = [
  "offer",
  "persona",
  "sequence",
  "mailboxes",
  "companies",
  "review",
] as const;
export type StepId = (typeof STEP_IDS)[number];
