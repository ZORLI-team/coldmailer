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
import type { AccountSettings } from "../../platform/settings/index.ts";
import type { DnsResolver } from "../domains/index.ts";
import { memoizedMx } from "./checks/mx.ts";
import { runChecks } from "./checks/run.ts";
import { contactFindingSection, type ContactFindingSettings } from "./section.ts";
import { emailRowOf, isStale, saveEmailQuery, type ContactEmailRow } from "./store.ts";

export interface GateContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly settings: AccountSettings;
  readonly resolver: DnsResolver;
}

export const REFUSAL_REASONS = [
  "not_checked",
  "invalid",
  "unchecked",
  "risky",
  "free_mail",
] as const;
export type RefusalReason = (typeof REFUSAL_REASONS)[number];

export type EnrollVerdict =
  | { readonly allowed: true; readonly email: ContactEmailRow }
  | {
      readonly allowed: false;
      readonly reason: RefusalReason;
      readonly email: ContactEmailRow | null;
    };

/** Why an address with this last check may not be enrolled under `settings`, or null when it may. */
function refusalOf(email: ContactEmailRow, settings: ContactFindingSettings): RefusalReason | null {
  if (email.checks.freeMail && !settings.allowFreeMail) return "free_mail";
  if (email.status === "valid" || (email.status === "risky" && settings.acceptRisky)) return null;
  return email.status;
}

/**
 * Why `enrollableAddress` would refuse a contact's address now, without
 * checking it again; null when it would allow it, or would first check it
 * again because its last check is old (CR-240).
 */
export async function knownRefusal(
  { runtime, settings }: Pick<GateContext, "runtime" | "settings">,
  workspaceId: Id<"ws">,
  address: string | null,
): Promise<RefusalReason | null> {
  if (address === null) return "not_checked";
  const email = await emailRowOf(runtime.db.forWorkspace(workspaceId), address);
  if (email === null) return "not_checked";
  const refusal = refusalOf(email, await settings.value(contactFindingSection));
  // The domain decides free mail, so a new check cannot change it.
  return refusal !== "free_mail" && isStale(email, runtime.now()) ? null : refusal;
}

/**
 * Checks the address again with its source kept; saves and answers the new
 * row. With `keepWhenInconclusive`, a check that could not answer (DNS did
 * not respond) changes nothing: the last result stands and the address is
 * checked again next time (CR-139).
 */
export async function recheckEmail(
  context: GateContext,
  workspaceId: Id<"ws">,
  row: ContactEmailRow,
  options: { readonly keepWhenInconclusive?: boolean } = {},
): Promise<ContactEmailRow> {
  const { runtime, logger } = context;
  const result = await runChecks(
    { mx: memoizedMx(context.resolver) },
    {
      address: row.address,
      source: row.source,
      pattern: row.checks.pattern,
      last: row.checks,
    },
  );
  if (result.checks.mx === "failed" && options.keepWhenInconclusive === true) {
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
  const reason = refusalOf(email, await context.settings.value(contactFindingSection));
  return reason === null ? { allowed: true, email } : { allowed: false, reason, email };
}
