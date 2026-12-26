/**
 * The contact email rows (F-039): one per address in a workspace, written
 * or rewritten by each check (AC-F039-4); a company's people and their
 * addresses, a page of CONTACT_EMAILS_PAGE_SIZE at a time.
 */
import { CONTACT_EMAILS_PAGE_SIZE, REVERIFY_EMAIL_AFTER_DAYS } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import {
  asc,
  contactEmails,
  contacts,
  eq,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";

export type ContactEmailRow = Row<typeof contactEmails>;
export type ContactEmailFields = Omit<ContactEmailRow, "workspaceId" | "createdAt" | "updatedAt">;
export type ContactRow = Row<typeof contacts>;

/** True when the address's checks are older than REVERIFY_EMAIL_AFTER_DAYS. */
export function isStale(row: Pick<ContactEmailRow, "checkedAt">, now: number): boolean {
  return now - row.checkedAt >= REVERIFY_EMAIL_AFTER_DAYS * MS_PER_DAY;
}

export async function emailRowOf(
  workspace: ScopedRepository,
  address: string,
): Promise<ContactEmailRow | null> {
  const [row] = await workspace.select(contactEmails, {
    where: eq(contactEmails.address, address.trim().toLowerCase()),
    limit: 1,
  });
  return row ?? null;
}

/** The company's checked addresses, by address. */
export async function emailsOfCompany(
  workspace: ScopedRepository,
  companyId: string,
): Promise<ContactEmailRow[]> {
  return await workspace.select(contactEmails, {
    where: eq(contactEmails.companyId, companyId),
    orderBy: [asc(contactEmails.address)],
    limit: CONTACT_EMAILS_PAGE_SIZE,
  });
}

/** The company's people, oldest first. */
export async function peopleOfCompany(
  workspace: ScopedRepository,
  companyId: string,
): Promise<ContactRow[]> {
  return await workspace.select(contacts, {
    where: eq(contacts.companyId, companyId),
    orderBy: [asc(contacts.createdAt), asc(contacts.id)],
    limit: CONTACT_EMAILS_PAGE_SIZE,
  });
}

/** Writes the address's row: a new one, or over its last check. */
export function saveEmailQuery(
  workspace: ScopedRepository,
  existing: ContactEmailRow | null,
  fields: ContactEmailFields,
): ScopedQuery<unknown> {
  if (existing === null) return workspace.insert(contactEmails, fields);
  return workspace.update(contactEmails, fields, eq(contactEmails.address, fields.address));
}
