/**
 * The intent table (docs/REFERENCE.md, Triage): what each label asks for and
 * whether a reply is drafted. Triage carries out `suppress` itself; every
 * other action travels in `triage.completed` to the feature that owns it
 * (the sequence engine stops and pauses, notifications tell the owner,
 * prospects close contacts, schedule follow-ups and create referrals).
 */
import type { TriageDetails } from "@ce/db";

export const TRIAGE_INTENTS = Object.freeze([
  "interested",
  "meeting_request",
  "question",
  "objection",
  "not_now",
  "not_interested",
  "out_of_office",
  "referral",
  "wrong_person",
  "unsubscribe",
  "auto_reply",
  "bounce",
] as const);
export type TriageIntent = (typeof TRIAGE_INTENTS)[number];

/** The intents the classifier may answer: bounces are recognised by their reports only. */
export const CLASSIFIER_INTENTS = Object.freeze(
  TRIAGE_INTENTS.filter((intent): intent is Exclude<TriageIntent, "bounce"> => intent !== "bounce"),
);
export type ClassifierIntent = (typeof CLASSIFIER_INTENTS)[number];

export const TRIAGE_ACTIONS = Object.freeze([
  "stop_company",
  "stop_contact",
  "pause_contact",
  "suppress",
  "close_contact",
  "notify_owner",
  "follow_up",
  "create_referral",
] as const);
export type TriageAction = (typeof TRIAGE_ACTIONS)[number];

export type TriageReply = "full" | "short" | "none";

interface IntentRow {
  readonly actions: readonly TriageAction[];
  readonly reply: TriageReply;
}

export const INTENT_TABLE: Readonly<Record<TriageIntent, IntentRow>> = Object.freeze({
  interested: { actions: ["stop_company", "notify_owner"], reply: "full" },
  meeting_request: { actions: ["stop_company", "notify_owner"], reply: "full" },
  question: { actions: ["stop_company"], reply: "full" },
  objection: { actions: ["stop_contact"], reply: "full" },
  not_now: { actions: ["stop_contact", "follow_up"], reply: "short" },
  not_interested: { actions: ["stop_contact", "close_contact"], reply: "none" },
  out_of_office: { actions: ["pause_contact"], reply: "none" },
  referral: { actions: ["stop_contact", "create_referral"], reply: "short" },
  wrong_person: { actions: ["stop_contact"], reply: "full" },
  unsubscribe: { actions: ["suppress", "stop_contact"], reply: "none" },
  auto_reply: { actions: [], reply: "none" },
  bounce: { actions: [], reply: "none" },
});

export interface IntentPlan {
  readonly actions: readonly TriageAction[];
  readonly reply: TriageReply;
  /** The day an out-of-office pause ends: the day after the return date. */
  readonly resumeOn: string | null;
  /** The day of a not-now follow-up, when the reply names one. */
  readonly followUpOn: string | null;
}

const MS_PER_DAY = 86_400_000;

/** The next calendar day of a `YYYY-MM-DD` date. */
export function dayAfter(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + MS_PER_DAY).toISOString().slice(0, 10);
}

/** What the intent table asks for this label and what the reply said. */
export function planFor(intent: TriageIntent, details: TriageDetails | null): IntentPlan {
  const row = INTENT_TABLE[intent];
  const returnDate = details?.returnDate ?? null;
  return {
    actions: row.actions,
    reply: row.reply,
    resumeOn: intent === "out_of_office" && returnDate !== null ? dayAfter(returnDate) : null,
    followUpOn: intent === "not_now" ? (details?.followUpDate ?? null) : null,
  };
}
