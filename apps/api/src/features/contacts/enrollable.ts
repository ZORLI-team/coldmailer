/**
 * Whether an address may be enrolled (AC-F039-3, AC-F039-4): only one
 * contact finding checked, whose last check found it `valid`, or `risky`
 * when the workspace's `contact_finding` settings accept risk; never one
 * at a free mail service unless the workspace allows those. An address
 * whose checks are older than REVERIFY_EMAIL_AFTER_DAYS is checked again
 * first (its source and the pattern it was checked against are kept), and
 * the new result saved. Campaigns (T-053) and the sequence engine ask this
 * before an enrolment or a send (CR-074).
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import type { DnsResolver } from "../domains/index.ts";
import { memoizedMx } from "./checks/mx.ts";
import { runChecks } from "./checks/run.ts";
import { orNone, readyVerifier, type ContactAccount } from "./providers/providers.ts";
import { contactFindingSection } from "./providers/section.ts";
import { emailRowOf, isStale, saveEmailQuery, type ContactEmailRow } from "./store.ts";

export interface GateContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly account: ContactAccount;
  readonly resolver: DnsResolver;
}

export type RefusalReason = "not_checked" | "invalid" | "unchecked" | "risky" | "free_mail";

export type EnrollVerdict =
  | { readonly allowed: true; readonly email: ContactEmailRow }
  | {
      readonly allowed: false;
      readonly reason: RefusalReason;
      readonly email: ContactEmailRow | null;
    };

/**
 * Checks the address again with its source kept; saves and answers the new
 * row. With `keepWhenInconclusive`, a check that could not answer (DNS did
 * not respond, the verifier was unavailable) changes nothing: the last
 * result stands and the address is checked again next time (CR-139).
 */
export async function recheckEmail(
  context: GateContext,
  workspaceId: Id<"ws">,
  row: ContactEmailRow,
  options: { readonly keepWhenInconclusive?: boolean } = {},
): Promise<ContactEmailRow> {
  const { runtime, logger } = context;
  const settings = await context.account.settings.value(contactFindingSection);
  const result = await runChecks(
    {
      mx: memoizedMx(context.resolver),
      verifier: () => orNone(() => readyVerifier(context.account, settings), logger),
      logger,
    },
    { address: row.address, source: row.source, pattern: row.checks.pattern },
  );
  const inconclusive =
    result.checks.mx === "failed" || result.checks.verifier?.verdict === "unavailable";
  if (inconclusive && options.keepWhenInconclusive === true) {
    logger.warn("contact email check inconclusive; last result kept", { reason: result.reason });
    return row;
  }
  const now = runtime.now();
  const fields = {
    address: row.address,
    contactId: row.contactId,
    companyId: row.companyId,
    domain: row.domain,
    source: row.source,
    sourceDetail: row.sourceDetail,
    pattern: row.pattern,
    status: result.status,
    reason: result.reason,
    checks: result.checks,
    foundAt: row.foundAt,
    checkedAt: now,
    runId: row.runId,
  };
  const workspace = runtime.db.forWorkspace(workspaceId);
  await workspace
    .unitOfWork()
    .add(saveEmailQuery(workspace, row, fields))
    .commit();
  logger.info("contact email checked again", { status: result.status, reason: result.reason });
  return { ...row, ...fields, updatedAt: now };
}

export async function enrollableAddress(
  context: GateContext,
  workspaceId: Id<"ws">,
  address: string,
): Promise<EnrollVerdict> {
  const { runtime } = context;
  const found = await emailRowOf(runtime.db.forWorkspace(workspaceId), address);
  if (found === null) return { allowed: false, reason: "not_checked", email: null };
  const email = isStale(found, runtime.now())
    ? await recheckEmail(context, workspaceId, found, { keepWhenInconclusive: true })
    : found;
  const settings = await context.account.settings.value(contactFindingSection);
  if (email.checks.freeMail && !settings.allowFreeMail)
    return { allowed: false, reason: "free_mail", email };
  if (email.status === "valid") return { allowed: true, email };
  if (email.status === "risky")
    return settings.acceptRisky
      ? { allowed: true, email }
      : { allowed: false, reason: "risky", email };
  return { allowed: false, reason: email.status, email };
}
