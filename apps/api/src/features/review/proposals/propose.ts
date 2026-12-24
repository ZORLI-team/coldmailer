/**
 * Proposed persona changes (AC-F041-2), worked out by code from what
 * people said: calibration marks (fit or not on a sample company, beside
 * what fit scoring decided) and review rejections (not a fit, wrong
 * person). No model is asked; each proposal is one change a person can
 * apply as the persona's next version, or dismiss.
 *
 * - A company marked not a fit that scoring accepted: raise the fit
 *   threshold just above its score, unless that would turn away a company
 *   marked a fit.
 * - A company marked a fit that the score turned away: lower the threshold
 *   to its score, unless that would let in a company marked not a fit.
 * - A company marked a fit that a hard rule turned away: widen the staff
 *   range to it, add its place, or drop the disqualifier its words matched.
 * - The same industry among PERSONA_PROPOSAL_MIN_SIGNALS or more not-fit
 *   marks and not-a-fit rejections, and no fit mark: add it as a negative
 *   keyword.
 * - The same persona title behind PERSONA_PROPOSAL_MIN_SIGNALS or more
 *   wrong-person rejections: remove it.
 */
import { FIT_SCORE_MAX, PERSONA_PROPOSAL_MIN_SIGNALS } from "@ce/core/constants";
import { mentions, type FitTurnAwayRule } from "@ce/core/fit";
import type { CalibrationMark, RejectReason } from "../events.ts";

export const PROPOSAL_KINDS = Object.freeze([
  "raise_threshold",
  "lower_threshold",
  "widen_size_min",
  "widen_size_max",
  "add_location",
  "add_negative",
  "remove_title",
  "remove_disqualifier",
] as const);
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];

export interface ProposalChange {
  readonly kind: ProposalKind;
  readonly value: string | number;
}

export interface Proposal {
  /** `<kind>:<value>`, lower case. */
  readonly key: string;
  readonly change: ProposalChange;
  /** How many marks or rejections support it. */
  readonly signals: number;
}

/** What the persona's current version says, as far as proposals touch it. */
export interface PersonaFacts {
  readonly titles: readonly string[];
  readonly negatives: readonly string[];
  readonly disqualifiers: readonly string[];
  readonly locations: readonly string[];
  readonly employeesMin: number | null;
  readonly employeesMax: number | null;
  readonly threshold: number;
}

/** A calibration mark with what scoring decided and what the import named. */
export interface MarkedCompany {
  readonly mark: CalibrationMark;
  readonly industry: string | null;
  readonly employees: number | null;
  readonly location: string | null;
  /** The industry and research's brief, for the disqualifier words. */
  readonly text: string;
  readonly fit: {
    readonly status: "accepted" | "rejected" | "unscored";
    readonly source: "rules" | "model" | "answers" | "person";
    readonly score: number | null;
    readonly rule: FitTurnAwayRule | null;
  } | null;
}

export interface Rejection {
  readonly reason: RejectReason;
  readonly title: string | null;
  readonly industry: string | null;
}

export interface Feedback {
  readonly marks: readonly MarkedCompany[];
  readonly rejections: readonly Rejection[];
}

export function proposalKey(change: ProposalChange): string {
  return `${change.kind}:${String(change.value).trim().toLowerCase()}`;
}

const proposal = (change: ProposalChange, signals: number): Proposal => ({
  key: proposalKey(change),
  change,
  signals,
});

const same = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();
const scored = (marks: readonly MarkedCompany[]) =>
  marks.flatMap((each) => {
    const score = each.fit?.score ?? null;
    return score === null ? [] : [{ ...each, score }];
  });

function thresholds(persona: PersonaFacts, marks: readonly MarkedCompany[]): Proposal[] {
  const withScore = scored(marks);
  const fitScores = withScore.filter((each) => each.mark === "fit").map((each) => each.score);
  const notFitScores = withScore
    .filter((each) => each.mark === "not_fit")
    .map((each) => each.score);
  const found: Proposal[] = [];
  const letIn = withScore.filter(
    (each) => each.mark === "not_fit" && each.fit?.status === "accepted",
  );
  if (letIn.length > 0) {
    const raised = Math.max(...letIn.map((each) => each.score)) + 1;
    if (
      raised <= FIT_SCORE_MAX &&
      raised > persona.threshold &&
      fitScores.every((s) => s >= raised)
    )
      found.push(proposal({ kind: "raise_threshold", value: raised }, letIn.length));
  }
  const keptOut = withScore.filter(
    (each) => each.mark === "fit" && each.fit?.status === "rejected" && each.fit.source === "model",
  );
  if (keptOut.length > 0) {
    const lowered = Math.min(...keptOut.map((each) => each.score));
    if (lowered < persona.threshold && notFitScores.every((s) => s < lowered))
      found.push(proposal({ kind: "lower_threshold", value: lowered }, keptOut.length));
  }
  return found;
}

function hardRules(persona: PersonaFacts, marks: readonly MarkedCompany[]): Proposal[] {
  const turnedAway = (rule: FitTurnAwayRule) =>
    marks.filter(
      (each) => each.mark === "fit" && each.fit?.status === "rejected" && each.fit.rule === rule,
    );
  const found: Proposal[] = [];
  const sizes = turnedAway("size").flatMap((each) =>
    each.employees === null ? [] : [each.employees],
  );
  const below = sizes.filter(
    (size) => persona.employeesMin !== null && size < persona.employeesMin,
  );
  const above = sizes.filter(
    (size) => persona.employeesMax !== null && size > persona.employeesMax,
  );
  if (below.length > 0)
    found.push(proposal({ kind: "widen_size_min", value: Math.min(...below) }, below.length));
  if (above.length > 0)
    found.push(proposal({ kind: "widen_size_max", value: Math.max(...above) }, above.length));
  const places = new Map<string, { value: string; signals: number }>();
  for (const each of turnedAway("region")) {
    const place = each.location?.trim() ?? "";
    if (place === "" || persona.locations.some((known) => same(known, place))) continue;
    const key = place.toLowerCase();
    places.set(key, {
      value: places.get(key)?.value ?? place,
      signals: (places.get(key)?.signals ?? 0) + 1,
    });
  }
  for (const place of places.values())
    found.push(proposal({ kind: "add_location", value: place.value }, place.signals));
  const words = [...persona.disqualifiers, ...persona.negatives];
  for (const word of new Set(words)) {
    const matched = turnedAway("disqualifier").filter((each) => mentions(each.text, word));
    if (matched.length > 0)
      found.push(proposal({ kind: "remove_disqualifier", value: word }, matched.length));
  }
  return found;
}

function negatives(persona: PersonaFacts, feedback: Feedback): Proposal[] {
  const fitIndustries = feedback.marks
    .filter((each) => each.mark === "fit")
    .flatMap((each) => (each.industry === null ? [] : [each.industry]));
  const counted = new Map<string, { value: string; signals: number }>();
  const against = [
    ...feedback.marks.filter((each) => each.mark === "not_fit"),
    ...feedback.rejections.filter((each) => each.reason === "not_a_fit"),
  ];
  for (const each of against) {
    const industry = each.industry?.trim() ?? "";
    if (industry === "") continue;
    const key = industry.toLowerCase();
    counted.set(key, {
      value: counted.get(key)?.value ?? industry,
      signals: (counted.get(key)?.signals ?? 0) + 1,
    });
  }
  const known = [...persona.negatives, ...persona.disqualifiers];
  return [...counted.values()]
    .filter(
      (each) =>
        each.signals >= PERSONA_PROPOSAL_MIN_SIGNALS &&
        !fitIndustries.some((industry) => same(industry, each.value)) &&
        !known.some((word) => same(word, each.value)),
    )
    .map((each) => proposal({ kind: "add_negative", value: each.value }, each.signals));
}

function titles(persona: PersonaFacts, rejections: readonly Rejection[]): Proposal[] {
  const wrong = rejections.filter((each) => each.reason === "wrong_person" && each.title !== null);
  return persona.titles.flatMap((title) => {
    const signals = wrong.filter((each) => mentions(each.title ?? "", title)).length;
    return signals >= PERSONA_PROPOSAL_MIN_SIGNALS
      ? [proposal({ kind: "remove_title", value: title }, signals)]
      : [];
  });
}

/** Every change the feedback supports, each once. */
export function proposeChanges(persona: PersonaFacts, feedback: Feedback): Proposal[] {
  const all = [
    ...thresholds(persona, feedback.marks),
    ...hardRules(persona, feedback.marks),
    ...negatives(persona, feedback),
    ...titles(persona, feedback.rejections),
  ];
  const byKey = new Map(all.map((each) => [each.key, each]));
  return [...byKey.values()];
}
