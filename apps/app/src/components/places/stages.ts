/** The stages people and companies go through (CR-204), in order, with their names and tones. */
import { plw } from "./messages.ts";
import type { CompanyStage, PersonStage } from "./stage-lists.ts";

export { COMPANY_STAGES, PERSON_STAGES } from "./stage-lists.ts";
export type { CompanyStage, PersonStage } from "./stage-lists.ts";

type Tone = "neutral" | "positive" | "accent" | "waiting" | "caution" | "critical";

export const PERSON_TONE: Readonly<Record<PersonStage, Tone>> = {
  not_started: "neutral",
  researching: "accent",
  writing: "accent",
  in_review: "waiting",
  queued: "waiting",
  in_sequence: "accent",
  paused: "caution",
  replied: "positive",
  finished: "neutral",
  stopped: "critical",
  left_out: "neutral",
};

/**
 * The tones of a chart of people: a chip stands alone, but in a chart "in
 * review" and "in the queue" touch, so what is on its way out is blue.
 */
export const PERSON_MARK = { ...PERSON_TONE, queued: "strong" } as const;

export const COMPANY_TONE: Readonly<Record<CompanyStage, Tone>> = {
  not_started: "neutral",
  researching: "accent",
  needs_look: "caution",
  fits: "positive",
  not_a_fit: "neutral",
  failed: "critical",
  do_not_contact: "neutral",
};

export const personStage = (stage: PersonStage): string => plw(`person.${stage}`);
export const companyStage = (stage: CompanyStage): string => plw(`company.${stage}`);

/** Everybody, from the counts of each stage. */
export const everyone = (counts: Readonly<Record<string, number>>): number =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);
