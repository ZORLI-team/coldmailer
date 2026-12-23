/** How a domain's status and each record's result read on the screen. */
import type { MailboxScreensWord } from "../../components/messages.ts";
import type { RecordCheck, SendingDomain } from "../queries.ts";

type Tone = "positive" | "caution" | "waiting" | "neutral" | "critical";

export const RECORD_LABEL: Readonly<Record<RecordCheck["kind"], MailboxScreensWord>> = {
  mx: "sendingDomains.record.mx",
  spf: "sendingDomains.record.spf",
  dkim: "sendingDomains.record.dkim",
  dmarc: "sendingDomains.record.dmarc",
};

const RESULT: Readonly<Record<RecordCheck["status"], { label: MailboxScreensWord; tone: Tone }>> = {
  pass: { label: "sendingDomains.result.pass", tone: "positive" },
  missing: { label: "sendingDomains.result.missing", tone: "caution" },
  invalid: { label: "sendingDomains.result.invalid", tone: "caution" },
  lookup_failed: { label: "sendingDomains.result.lookup_failed", tone: "waiting" },
};

export function statusOf(domain: SendingDomain): { label: MailboxScreensWord; tone: Tone } {
  if (domain.status === "pending")
    return { label: "sendingDomains.status.pending", tone: "waiting" };
  if (domain.status === "failing")
    return { label: "sendingDomains.status.failing", tone: "critical" };
  if (domain.main) return { label: "sendingDomains.status.main", tone: "neutral" };
  return { label: "sendingDomains.status.passing", tone: "positive" };
}

const PROBLEM: Readonly<Record<string, MailboxScreensWord>> = {
  null_mx: "sendingDomains.problem.null_mx",
  multiple_records: "sendingDomains.problem.multiple_records",
  allows_anyone: "sendingDomains.problem.allows_anyone",
  no_policy: "sendingDomains.problem.no_policy",
  key_revoked: "sendingDomains.problem.key_revoked",
};

/** A record's result in the table; one that passes with a warning says so (CR-168). */
export function resultOf(record: RecordCheck): { label: MailboxScreensWord; tone: Tone } {
  if (record.warning === "no_reports")
    return { label: "sendingDomains.result.no_reports", tone: "caution" };
  return RESULT[record.status];
}

/** What to do about a record that did not pass, or passes with a warning, in a sentence. */
export function adviceOf(record: RecordCheck): MailboxScreensWord {
  if (record.warning === "no_reports")
    return record.fix?.value == null
      ? "sendingDomains.warning.no_reports_unknown"
      : "sendingDomains.warning.no_reports";
  if (record.status === "invalid" && record.problem !== null)
    return PROBLEM[record.problem] ?? "sendingDomains.advice.invalid";
  if (record.status === "lookup_failed") return "sendingDomains.advice.lookup_failed";
  if (record.fix?.value === null)
    return `sendingDomains.advice.${record.kind}` as MailboxScreensWord;
  return "sendingDomains.advice.add";
}
