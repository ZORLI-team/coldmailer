/**
 * What an address's checks add up to (AC-F039-2), in order:
 *
 * | Found | Status | Reason |
 * | --- | --- | --- |
 * | Not a well-formed address | invalid | `syntax` |
 * | The domain has no MX record, or a null MX | invalid | `no_mx` |
 * | The DNS lookup failed | unchecked | `mx_unknown` |
 * | An outside verifier once found the mailbox gone (stored before CR-147) | invalid | `verifier_invalid` |
 * | Seen on the company's own pages | valid | `seen_on_page` |
 * | Imported by a person | valid | `imported` |
 * | Given by a colleague in a reply (CR-222) | valid | `given_in_reply` |
 * | Follows the domain's learned pattern, enough addresses backing it | valid | `pattern_match` |
 * | Follows a pattern too few addresses back | risky | `pattern_weak` |
 * | Does not follow the learned pattern | risky | `pattern_mismatch` |
 * | No pattern is known | risky | `pattern_unknown` |
 *
 * A free mail domain never changes the status: enrolment leaves those
 * addresses out unless the workspace allows them (AC-F039-3).
 */
import type { ContactEmailChecks } from "@ce/db";

export type EmailStatus = "valid" | "risky" | "invalid" | "unchecked";
export type EmailSource = "page" | "pattern" | "finder" | "import" | "referral";

export interface Verdict {
  readonly status: EmailStatus;
  readonly reason: string;
}

export function verdictOf(source: EmailSource, checks: ContactEmailChecks): Verdict {
  if (!checks.syntax) return { status: "invalid", reason: "syntax" };
  if (checks.mx === "none") return { status: "invalid", reason: "no_mx" };
  if (checks.mx === "failed") return { status: "unchecked", reason: "mx_unknown" };
  if (checks.verifier?.verdict === "invalid")
    return { status: "invalid", reason: "verifier_invalid" };
  if (source === "page") return { status: "valid", reason: "seen_on_page" };
  if (source === "import") return { status: "valid", reason: "imported" };
  if (source === "referral") return { status: "valid", reason: "given_in_reply" };
  if (checks.pattern === "match") return { status: "valid", reason: "pattern_match" };
  if (checks.pattern === "weak") return { status: "risky", reason: "pattern_weak" };
  if (checks.pattern === "mismatch") return { status: "risky", reason: "pattern_mismatch" };
  return { status: "risky", reason: "pattern_unknown" };
}
