/**
 * What triage decides about a reply (AC-F027-1, AC-F027-4): a rule labels
 * it, or it is left to be read, by an agent of the workspace (CR-185) or,
 * where agents do not read replies, by a person (Needs a look).
 */
import type { TriageDetails } from "@ce/db";
import type { ClassifierIntent, TriageIntent } from "./intents.ts";

/** Who is to read it. */
export type LeftTo = "agent" | "person";

export type Decision =
  | {
      readonly status: "completed";
      readonly intent: TriageIntent;
      readonly details: TriageDetails | null;
    }
  | {
      readonly status: "needs_review";
      readonly reason: LeftTo;
      readonly intent: ClassifierIntent | null;
      readonly details: null;
    };

/** The label a rule gave, with what the rule itself read. */
export function ruled(intent: TriageIntent, details: TriageDetails | null = null): Decision {
  return { status: "completed", intent, details };
}

/** A reply to be read; `mayStop` says that it may ask to stop. */
export function leftTo(reason: LeftTo, mayStop: boolean): Decision {
  return {
    status: "needs_review",
    reason,
    intent: mayStop ? "unsubscribe" : null,
    details: null,
  };
}
