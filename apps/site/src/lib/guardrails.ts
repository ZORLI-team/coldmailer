/** The landing page's guardrails table, worded from the product's policy numbers. */
import { policyNumber } from "./policy.ts";

const SECONDS_PER_MINUTE = 60;
const PERCENT_PER_RATIO = 100;

/** One row of the guardrails table. */
export interface Guardrail {
  what: string;
  rule: string;
}

/** The defaults every workspace starts with, from CONSTANTS.md. */
export function guardrails(policy: Map<string, string>): Guardrail[] {
  const value = (name: string) => policyNumber(policy, name);
  const minutes = (name: string) => Math.round(value(name) / SECONDS_PER_MINUTE);
  const percent = Math.round(value("BOUNCE_PAUSE_RATE") * PERCENT_PER_RATIO);
  return [
    {
      what: "Sends per mailbox",
      rule: `${value("DAILY_CAP_WARMED")} a day once warmed; new mailboxes start at ${value("RAMP_START_PER_DAY")} and add ${value("RAMP_STEP_PER_DAY")} a day`,
    },
    {
      what: "Spacing",
      rule: `${minutes("SEND_SPACING_MIN_SECONDS")} to ${minutes("SEND_SPACING_MAX_SECONDS")} minutes between sends, during the prospect's working hours`,
    },
    {
      what: "Bounces",
      rule: `A mailbox pauses itself above ${percent}% over ${value("BOUNCE_PAUSE_WINDOW_DAYS")} days, from ${value("BOUNCE_PAUSE_MIN")} bounces on`,
    },
    {
      what: "Approval",
      rule: `Every first email and reply waits for you; approving starts a ${value("UNDO_WINDOW_SECONDS")}-second window to take it back`,
    },
    {
      what: "Domains",
      rule: "Sending waits until SPF, DKIM and DMARC pass; once you name your main company domain, it is never used for cold email",
    },
    { what: "Unsubscribe", rule: "One click, honoured at once in every workspace" },
    {
      what: "Tracking",
      rule: "Off until you turn it on; opens are never tracked for recipients we can place in France (by time zone or domain)",
    },
  ];
}
