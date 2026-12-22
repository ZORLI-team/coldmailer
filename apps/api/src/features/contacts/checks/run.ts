/**
 * Running an address's checks (AC-F039-2): syntax, free mail, the domain's
 * MX records, then the domain's learned pattern. An outside verifier that
 * once found the mailbox gone (before CR-147 removed them) is still
 * believed when the address is checked again: the built-in checks cannot
 * see that, and would make the address sendable.
 */
import { normalizeAddress } from "@ce/adapters/addresses";
import type { ContactEmailChecks } from "@ce/db";
import { companyDomainOf } from "../../sequences/index.ts";
import { nameParts } from "../find/names.ts";
import { patternsOf, type LearnedPattern } from "../find/patterns.ts";
import type { MxStatus } from "./mx.ts";
import { verdictOf, type EmailSource, type Verdict } from "./verdict.ts";

export interface CheckDeps {
  /** The domain's MX status (asked once per domain). */
  readonly mx: (domain: string) => Promise<MxStatus>;
}

export interface CheckInput {
  readonly address: string;
  readonly source: EmailSource;
  /** The pattern check's result (see `patternCheck`). */
  readonly pattern: ContactEmailChecks["pattern"];
  /** What the address's last check found, when it was checked before. */
  readonly last?: ContactEmailChecks;
}

export interface Checked extends Verdict {
  readonly checks: ContactEmailChecks;
}

/** Whether `address` follows the domain's learned pattern for the person `name`. */
export function patternCheck(
  learned: LearnedPattern | null,
  name: string | null,
  address: string,
): ContactEmailChecks["pattern"] {
  const parts = name === null ? null : nameParts(name);
  if (learned === null || parts === null) return "none";
  const local = address.slice(0, address.lastIndexOf("@"));
  if (!patternsOf(parts, local).includes(learned.pattern)) return "mismatch";
  return learned.confident ? "match" : "weak";
}

export async function runChecks(deps: CheckDeps, input: CheckInput): Promise<Checked> {
  const address = normalizeAddress(input.address);
  const base = {
    syntax: address !== null,
    pattern: input.pattern,
    freeMail: address !== null && companyDomainOf(address) === null,
  };
  if (address === null) {
    const checks: ContactEmailChecks = { ...base, mx: "skipped", verifier: null };
    return { ...verdictOf(input.source, checks), checks };
  }
  const mx = await deps.mx(address.slice(address.lastIndexOf("@") + 1));
  const verifier = input.last?.verifier?.verdict === "invalid" ? input.last.verifier : null;
  const checks: ContactEmailChecks = { ...base, mx, verifier };
  return { ...verdictOf(input.source, checks), checks };
}
