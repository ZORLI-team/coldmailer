/**
 * Where a scored company lands (F-038, AC-F038-2): at or above its
 * persona's threshold it is accepted, below it rejected; a company a hard
 * rule turned away is rejected without a score. A person may move a
 * rejected company back (AC-F038-3); it keeps its reason.
 */
import { FIT_SCORE_MAX } from "../constants/index.ts";

export const FIT_STATUSES = Object.freeze(["accepted", "rejected", "unscored"] as const);
export type FitStatus = (typeof FIT_STATUSES)[number];

/**
 * Who decided: a hard rule, the checked answers of a research form (CR-185), or
 * a person moving it back. `model` is only on scores from before the built-in
 * AI was removed (CR-186).
 */
export const FIT_SOURCES = Object.freeze(["rules", "model", "person", "answers"] as const);
export type FitSource = (typeof FIT_SOURCES)[number];

/** True when `value` is a whole score on the scale. */
export function isFitScore(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= FIT_SCORE_MAX;
}

/** Accepted at or above the threshold, rejected below it. */
export function fitStatusOf(score: number, threshold: number): "accepted" | "rejected" {
  return score >= threshold ? "accepted" : "rejected";
}
