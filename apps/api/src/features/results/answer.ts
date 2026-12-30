/** What results are asked with and answer (F-043). */
import type { DayCounts } from "./days.ts";
import type { WinGroup } from "./wins.ts";

export interface ResultsQuery {
  /** A `cmp_` id, or null for every campaign. */
  campaignId: string | null;
  days: number;
  now: number;
}

export interface Rates {
  sent: number;
  /** People whose first email went in the period: what a reply rate divides by (CR-139). */
  contacted: number;
  replied: number;
  positive: number;
  unsubscribed: number;
  /** People an email to whom failed for good (CR-163). */
  bounced: number;
  /** People with a meeting booked by them, or by a colleague of theirs (CR-158). */
  meetings: number;
}

/** With the people contacted in the period who did what a goal wants (CR-255). */
export interface WonRates extends Rates {
  wins: number;
}

export interface RateGroup extends Rates {
  key: string;
  label: string;
}

export interface WonGroup extends RateGroup {
  wins: number;
}

export interface ModelGroup {
  key: string;
  kind: "reply" | "first_email";
  model: string;
  /** Who wrote them, for people: the agent's name, or the model's for old drafts. */
  label: string;
  drafts: number;
  unedited: number;
}

export interface ResultsView {
  campaignId: string | null;
  days: number;
  from: string;
  to: string;
  partial: boolean;
  totals: WonRates;
  /** Every day of the period, oldest first (CR-206). */
  byDay: DayCounts[];
  byPersona: WonGroup[];
  byAngle: RateGroup[];
  /** By why each first email was written when it was (CR-189). */
  byWhyNow: RateGroup[];
  /** The subject lines most people were contacted with, RESULTS_SUBJECTS_MAX at most (CR-163). */
  bySubject: RateGroup[];
  byStep: RateGroup[];
  byMailbox: RateGroup[];
  byModel: ModelGroup[];
  /** Each campaign's own totals, most sent first; empty when one campaign is asked for (CR-150). */
  byCampaign: WonGroup[];
  /** Each win of each goal, most first (CR-255). */
  byWin: WinGroup[];
  busyDomains: { domain: string; sent: number; limit: number }[];
}
