/**
 * Writes a domain's missing SPF and DMARC records through Cloudflare
 * (AC-F022-4), then checks the domain again. Only records the last check
 * found missing, with a value that can be known (`records.ts`), are
 * written, and only when the zone has none of that kind yet, so a record a
 * person made is never doubled or replaced. MX and DKIM come from the mail
 * provider and are never written.
 */
import { AppError } from "@ce/core/errors";
import { auditLog } from "@ce/db";
import type { Change, DomainsContext } from "../context.ts";
import { DOMAIN_ERRORS } from "../errors.ts";
import { mailboxesOn } from "../mailboxes.ts";
import { subjectOf } from "../model.ts";
import { fixFor } from "../records.ts";
import { runCheck } from "../run-check.ts";
import { requireDomain, type DomainRow } from "../store.ts";
import { workspaceCloudflare } from "./token.ts";

export const WRITABLE_RECORDS = Object.freeze(["spf", "dmarc"] as const);
export type WritableRecord = (typeof WRITABLE_RECORDS)[number];

const KIND_PREFIX: Readonly<Record<WritableRecord, RegExp>> = {
  spf: /^v=spf1(\s|$)/i,
  dmarc: /^v=DMARC1\s*(;|$)/i,
};

export interface WriteOutcome {
  record: WritableRecord;
  /** `written`, or `present` when the zone already had one (left as it was). */
  result: "written" | "present";
}

export async function writeRecords(
  context: DomainsContext,
  id: string,
  wanted: readonly WritableRecord[],
  change: Change,
): Promise<{ domain: DomainRow; outcomes: WriteOutcome[] }> {
  const { db } = context.runtime;
  const row = await requireDomain(db, change.workspaceId, id);
  const mailboxes = await mailboxesOn(db, change.workspaceId, row.domain);
  const { checks } = row;
  const fixes = wanted.map((record) => ({
    record,
    fix: checks === null ? null : fixFor(record, row.domain, checks, row.dkimSelector, mailboxes),
  }));
  for (const { record, fix } of fixes) {
    if (
      fix === null ||
      (!fix.writable && fix.value !== null) ||
      checks?.[record].status !== "missing"
    )
      throw new AppError(DOMAIN_ERRORS.notWritable, { details: { record } });
    if (!fix.writable) throw new AppError(DOMAIN_ERRORS.spfUnknown, { details: { record } });
  }
  const cloudflare = await workspaceCloudflare(context, change);
  const zone = await cloudflare.findZone(row.domain);
  if (zone === null)
    throw new AppError(DOMAIN_ERRORS.zoneNotFound, { details: { domain: row.domain } });
  const outcomes: WriteOutcome[] = [];
  for (const { record, fix } of fixes) {
    if (fix?.value == null) continue;
    const existing = await cloudflare.txtRecords(zone.id, fix.host);
    if (existing.some((content) => KIND_PREFIX[record].test(content.trim()))) {
      outcomes.push({ record, result: "present" });
      continue;
    }
    await cloudflare.createTxt(zone.id, fix.host, fix.value);
    outcomes.push({ record, result: "written" });
  }
  const repository = db.forWorkspace(change.workspaceId);
  await db.batch([
    repository.insert(auditLog, {
      actor: change.actor,
      action: "domain.records_written",
      subject: subjectOf(row.id),
      before: null,
      after: { zone: zone.name, outcomes },
      correlationId: change.correlationId,
    }),
  ]);
  return { domain: await runCheck(context, row, "records_written", change), outcomes };
}
