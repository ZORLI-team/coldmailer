/**
 * Running an address's checks (AC-F039-2): syntax, free mail, the domain's
 * MX records, the domain's learned pattern, then the workspace's outside
 * verifier when it has one ready (only for an address that passed syntax
 * and MX, so no credit is spent on one already known to fail). A verifier
 * that cannot answer is recorded as `unavailable` and the built-in verdict
 * stands.
 */
import { normalizeAddress } from "@ce/adapters/finders";
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { ContactEmailChecks } from "@ce/db";
import { companyDomainOf } from "../../sequences/index.ts";
import { nameParts } from "../find/names.ts";
import { patternsOf, type LearnedPattern } from "../find/patterns.ts";
import type { ReadyVerifier } from "../providers/providers.ts";
import type { MxStatus } from "./mx.ts";
import { verdictOf, type EmailSource, type Verdict } from "./verdict.ts";

export interface CheckDeps {
  /** The domain's MX status (asked once per domain). */
  readonly mx: (domain: string) => Promise<MxStatus>;
  /** The workspace's ready verifier, or null; asked only when there is something to verify. */
  readonly verifier: () => Promise<ReadyVerifier | null>;
  readonly logger: Logger;
}

export interface CheckInput {
  readonly address: string;
  readonly source: EmailSource;
  /** The pattern check's result (see `patternCheck`). */
  readonly pattern: ContactEmailChecks["pattern"];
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
  let verifier: ContactEmailChecks["verifier"] = null;
  const ready = mx === "found" ? await deps.verifier() : null;
  if (ready !== null) {
    try {
      const answer = await ready.adapter.verify(address);
      verifier = { provider: ready.provider, verdict: answer.verdict, detail: answer.detail };
    } catch (error) {
      const { code } = toAppError(error);
      deps.logger.warn("verifier did not answer", { provider: ready.provider, code });
      verifier = { provider: ready.provider, verdict: "unavailable", detail: code };
    }
  }
  const checks: ContactEmailChecks = { ...base, mx, verifier };
  return { ...verdictOf(input.source, checks), checks };
}
