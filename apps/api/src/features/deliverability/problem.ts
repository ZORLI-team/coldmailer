/**
 * What a delivery failure's enhanced status (RFC 3463) says went wrong
 * (CR-169). x.7.x is security or policy: spam filtering, a low sender
 * reputation, a failed SPF, DKIM or DMARC check, too much mail at once. All
 * of these are about who sends, so they count against the mailbox as
 * refusals. The exceptions are Exchange's recipient rules (a group or person
 * who only takes mail from chosen senders), which say nothing about the
 * sender.
 */
import type { DeliveryProblem } from "@ce/db";

const POLICY = /^[45]\.7\.\d{1,3}$/u;
const RECIPIENT_RULE = /^5\.7\.(?:12|124|129|13[0-6])$/u;
/** Gmail: the sending account reached its own daily limit. */
export const SENDER_LIMIT_STATUS = "5.4.5";

export function isRefusal(status: string | null): boolean {
  return status !== null && POLICY.test(status) && !RECIPIENT_RULE.test(status);
}

/** The problem a `bounce.detected` event reports. */
export function problemOf(kind: "hard" | "soft", status: string | null): DeliveryProblem {
  if (kind === "hard") return "bounced";
  return isRefusal(status) ? "refused" : "soft_bounced";
}

/** Whether their server turned the email down for good, by policy: writing again only repeats it. */
export function isFinalRefusal(status: string | null): boolean {
  return status?.startsWith("5.7.") === true;
}
