/**
 * What an address's checks add up to (AC-F039-2), in order:
 *
 * | Found | Status | Reason |
 * | --- | --- | --- |
 * | Not a well-formed address | invalid | `syntax` |
 * | The domain has no MX record, or a null MX | invalid | `no_mx` |
 * | The DNS lookup failed | unchecked | `mx_unknown` |
 * | The workspace's verifier answered | its verdict | `verifier_valid`, `verifier_risky`, `verifier_invalid` |
 * | Seen on the company's own pages | valid | `seen_on_page` |
 * | Imported by a person | valid | `imported` |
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
  const verified = checks.verifier?.verdict;
  if (verified !== undefined && verified !== "unavailable")
    return { status: verified, reason: `verifier_${verified}` };
  if (source === "page") return { status: "valid", reason: "seen_on_page" };
  if (source === "import") return { status: "valid", reason: "imported" };
  if (checks.pattern === "match") return { status: "valid", reason: "pattern_match" };
  if (checks.pattern === "weak") return { status: "risky", reason: "pattern_weak" };
  if (checks.pattern === "mismatch") return { status: "risky", reason: "pattern_mismatch" };
  return { status: "risky", reason: "pattern_unknown" };
}
