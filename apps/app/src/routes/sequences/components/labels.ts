/** How an enrolment's state and a step's timing read on the sequence screens. */
import { formatDate } from "../../../lib/format.ts";
import type { SequencesWord } from "./messages.ts";
import type { Enrolment } from "../queries.ts";

type Tone = "positive" | "accent" | "caution" | "waiting" | "neutral" | "critical";

export const STOP_REASON: Readonly<Record<NonNullable<Enrolment["stopReason"]>, SequencesWord>> = {
  replied: "sequences.stop.replied",
  company_replied: "sequences.stop.company_replied",
  meeting_booked: "sequences.stop.meeting_booked",
  unsubscribed: "sequences.stop.unsubscribed",
  suppressed: "sequences.stop.suppressed",
  bounced: "sequences.stop.bounced",
  not_delivered: "sequences.stop.not_delivered",
  mailbox_unhealthy: "sequences.stop.mailbox_unhealthy",
  domain_not_ready: "sequences.stop.domain_not_ready",
  content_invalid: "sequences.stop.content_invalid",
  send_failed: "sequences.stop.send_failed",
  workspace_archived: "sequences.stop.workspace_archived",
  stopped_by_person: "sequences.stop.stopped_by_person",
  expired: "sequences.stop.expired",
  not_started: "sequences.stop.not_started",
  address_not_enrollable: "sequences.stop.address_not_enrollable",
  do_not_contact: "sequences.stop.do_not_contact",
  campaign_ended: "sequences.stop.campaign_ended",
};

/** Stops that are an answer: the good end of a sequence (CR-226). */
const ANSWERED: ReadonlySet<Enrolment["stopReason"]> = new Set([
  "replied",
  "company_replied",
  "meeting_booked",
]);

export const PAUSE_REASON: Readonly<Record<NonNullable<Enrolment["pauseReason"]>, SequencesWord>> =
  {
    reply: "sequences.pause.reply",
    out_of_office: "sequences.pause.out_of_office",
    mailbox_removed: "sequences.pause.mailbox_removed",
    sending_blocked: "sequences.pause.sending_blocked",
  };

export interface EnrolmentState {
  readonly label: SequencesWord;
  readonly tone: Tone;
  /** Why, in a few words, or null. */
  readonly reason: SequencesWord | null;
}

export function stateOf(enrolment: Enrolment): EnrolmentState {
  switch (enrolment.status) {
    case "active":
      return { label: "sequences.status.active", tone: "accent", reason: null };
    case "paused":
      return {
        label: "sequences.status.paused",
        tone: "waiting",
        reason: enrolment.pauseReason === null ? null : PAUSE_REASON[enrolment.pauseReason],
      };
    case "stopped":
      return {
        label: "sequences.status.stopped",
        tone:
          enrolment.stopReason !== null && ANSWERED.has(enrolment.stopReason)
            ? "positive"
            : "critical",
        reason: enrolment.stopReason === null ? null : STOP_REASON[enrolment.stopReason],
      };
    case "completed":
      return { label: "sequences.status.completed", tone: "positive", reason: null };
  }
}

/** The day each step leaves, counted from enrolment: the delays added up. */
export function stepDays(steps: readonly { delayDays: number }[]): number[] {
  let day = 0;
  return steps.map((step) => (day += step.delayDays));
}

/** A time as the viewer's date, such as "16 Nov 2026" (src/lib/format.ts). */
export const dateOf = formatDate;
