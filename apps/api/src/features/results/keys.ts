/**
 * What results count and how they are grouped (F-043). A reply is any
 * triaged answer from the prospect except automatic mail (auto-replies,
 * absence notices, bounces); a positive reply is one triage labels
 * interested or a meeting request. Opens and clicks are never read here
 * (AC-F043-1, AC-F043-2): no tracking event is handled by results.
 */
import type { TriageIntent as Intent } from "../triage/intents.ts";

/** Intents that are not the prospect answering: never counted as replies. */
export const NOT_A_REPLY: readonly Intent[] = Object.freeze([
  "auto_reply",
  "out_of_office",
  "bounce",
]);
/** Intents that count as positive replies. */
export const POSITIVE_INTENTS: readonly Intent[] = Object.freeze(["interested", "meeting_request"]);

/** The dimensions results are grouped by, and the totals. */
export const RESULT_DIMENSIONS = Object.freeze([
  "total",
  "persona",
  "angle",
  "step",
  "mailbox",
  "model",
  "domain",
] as const);
export type ResultDimension = (typeof RESULT_DIMENSIONS)[number];

/** The campaign bucket of every count, and of sends outside any campaign. */
export const ALL_CAMPAIGNS = "*";
export const NO_CAMPAIGN = "none";
/** The key of the totals row. */
export const TOTAL_KEY = "all";

/** The UTC day of a time, `YYYY-MM-DD`. */
export function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, "YYYY-MM-DD".length);
}

/** An angle's group key: its use case with case and spacing folded. */
export function angleKeyOf(useCase: string): string {
  return useCase.trim().replace(/\s+/g, " ").toLowerCase();
}

/** A model's key: `<provider>/<model>`. */
export function modelKeyOf(provider: string, model: string): string {
  return `${provider}/${model}`;
}

/** The sending domain of a mailbox address, lower case. */
export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

const STEP_KEY = /^(enr_[0-9A-HJKMNP-TV-Z]{26}):(\d+)$/;
const DRAFT_KEY = /^(drf_[0-9A-HJKMNP-TV-Z]{26}):(\d+)$/;

/** A sequence step's idempotency key `<enrolment>:<position>` (CR-059), or null. */
export function stepOf(key: string | null): { enrollmentId: string; position: number } | null {
  const found = key === null ? null : STEP_KEY.exec(key);
  if (found?.[1] === undefined || found[2] === undefined) return null;
  return { enrollmentId: found[1], position: Number(found[2]) };
}

/** An approved reply's idempotency key `<draft>:<version>`, or null. */
export function draftOf(key: string | null): { draftId: string; version: number } | null {
  const found = key === null ? null : DRAFT_KEY.exec(key);
  if (found?.[1] === undefined || found[2] === undefined) return null;
  return { draftId: found[1], version: Number(found[2]) };
}
