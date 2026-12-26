/**
 * Where a person or a company stands (CR-204): one stage each, in the order
 * they go through them, so the counts of the stages add up to everybody and
 * nobody is left out of sight. `@ce/db` works a place out as
 * `<stage>:<reason>` (`personPlace`, `companyPlace`); the reason may be empty.
 */

export const PERSON_STAGES = Object.freeze([
  /** Nobody has started on them: their company is not researched, or no first email was asked for. */
  "not_started",
  /** Their company is being read, or an agent is on it. */
  "researching",
  /** Their first email is being written. */
  "writing",
  /** Their first email waits for a person in Review. */
  "in_review",
  /** Approved; their first email has not left yet. */
  "queued",
  /** At least one email has left and another will follow. */
  "in_sequence",
  /** Held: a reply to read, out of office, a campaign or mailbox that is paused. */
  "paused",
  "replied",
  /** Every email of the sequence has left, and nobody answered. */
  "finished",
  /** It ended early: a bounce, an unsubscribe, a person, a failure. */
  "stopped",
  /** Nobody will write to them unless a person changes something. */
  "left_out",
] as const);
export type PersonStage = (typeof PERSON_STAGES)[number];

export const COMPANY_STAGES = Object.freeze([
  "not_started",
  "researching",
  /** Research found too little to decide; a person has to look. */
  "needs_look",
  "fits",
  "not_a_fit",
  "failed",
  "do_not_contact",
] as const);
export type CompanyStage = (typeof COMPANY_STAGES)[number];

export interface Place<Stage extends string> {
  readonly stage: Stage;
  /** Why, as a code, or null when the stage says it all. */
  readonly reason: string | null;
}

/** A place as the database answers it, taken apart. */
export function placeOf<Stage extends string>(text: string): Place<Stage> {
  const at = text.indexOf(":");
  const reason = text.slice(at + 1);
  return { stage: text.slice(0, at) as Stage, reason: reason === "" ? null : reason };
}

/**
 * How many are at each stage, every stage named, from the counts of each.
 * One whose stage was not worked out yet (null) has just been added.
 */
export function stageCounts<Stage extends string>(
  stages: readonly Stage[],
  rows: readonly { readonly stage: string | null; readonly count: number }[],
): Record<Stage, number> {
  const counts = Object.fromEntries(stages.map((stage) => [stage, 0])) as Record<Stage, number>;
  for (const row of rows) {
    const stage = (row.stage as Stage | null) ?? stages[0];
    if (stage !== undefined) counts[stage] += row.count;
  }
  return counts;
}
