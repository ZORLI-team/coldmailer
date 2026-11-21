/** How a contact email row is answered by `/v1/contacts/emails`. */
import { isStale, type ContactEmailRow, type ContactRow } from "../store.ts";
import type { ContactFindingSettings } from "../providers/section.ts";

/** True when the address may be enrolled under `settings`, as last checked (AC-F039-3). */
export function enrollableNow(row: ContactEmailRow, settings: ContactFindingSettings): boolean {
  if (row.checks.freeMail && !settings.allowFreeMail) return false;
  return row.status === "valid" || (row.status === "risky" && settings.acceptRisky);
}

export function emailView(
  row: ContactEmailRow,
  person: ContactRow | null,
  settings: ContactFindingSettings,
  now: number,
) {
  return {
    address: row.address,
    contactId: row.contactId,
    name: person?.name ?? null,
    title: person?.title ?? null,
    source: row.source,
    sourceDetail: row.sourceDetail,
    status: row.status,
    reason: row.reason,
    checks: row.checks,
    foundAt: row.foundAt,
    checkedAt: row.checkedAt,
    recheckDue: isStale(row, now),
    enrollable: enrollableNow(row, settings),
  };
}
