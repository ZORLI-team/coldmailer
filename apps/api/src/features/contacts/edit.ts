/**
 * Editing a contact (CR-163): their name, first name, job title, address and
 * time zone; what is left out stays as it is.
 *
 * - A changed name without a first name forgets the stored first name, so
 *   emails greet them by the first word of the new one.
 * - A changed name or time zone also reaches the sequences they are in now,
 *   so the next email uses it; values someone set for one enrolment stay.
 * - A changed address is checked as an imported one is, and the old one's
 *   check is dropped. One an agent gave is kept as the agent's (CR-243) until
 *   a person confirms it, by saving the same address. It is refused while a
 *   sequence is emailing them (its thread is with the old address), when
 *   another contact has it, when it may not be emailed, and when the old
 *   address or the person opted out: a new address is no way round that.
 *   One whose old address bounced may be corrected.
 */
import { normalizeAddress } from "@ce/adapters/addresses";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  companies,
  contactEmails,
  contacts,
  enrollments,
  eq,
  inArray,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { dataValuesOf } from "../angles/template.ts";
import type { DnsResolver } from "../domains/index.ts";
import { addressHashOf, assertNotSuppressed, suppressionOf } from "../suppression/index.ts";
import { memoizedMx } from "./checks/mx.ts";
import { runChecks } from "./checks/run.ts";
import { CONTACT_ERRORS } from "./errors.ts";
import { emailRowOf, saveEmailQuery, type ContactEmailRow, type ContactRow } from "./store.ts";

export interface ContactChanges {
  readonly name?: string | undefined;
  readonly firstName?: string | null | undefined;
  readonly title?: string | null | undefined;
  readonly email?: string | undefined;
  readonly timeZone?: string | undefined;
}

export interface EditOptions {
  /** A member's agent made the change, not the member. */
  readonly byAgent: boolean;
}

export interface EditContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly resolver: () => Promise<DnsResolver>;
}

export interface EditedContact {
  readonly contact: ContactRow;
  /** The address's last check, or null for a contact without a checked one. */
  readonly email: ContactEmailRow | null;
}

type EnrollmentRow = typeof enrollments.$inferSelect;

async function liveEnrollments(workspace: ScopedRepository, contactId: string) {
  return await workspace.select(enrollments, {
    where: and(
      eq(enrollments.contactId, contactId),
      inArray(enrollments.status, ["active", "paused"]),
    ),
  });
}

/** Refuses a new address that may not be used for this contact; see the module comment. */
async function assertAddressAllowed(
  context: EditContext,
  workspaceId: Id<"ws">,
  contact: ContactRow,
  address: string,
  live: readonly EnrollmentRow[],
): Promise<void> {
  const { db } = context.runtime;
  if (contact.status === "closed") throw new AppError(CONTACT_ERRORS.closed);
  if (live.length > 0) throw new AppError(CONTACT_ERRORS.beingEmailed);
  const old =
    contact.email === null ? null : await suppressionOf(db, await addressHashOf(contact.email));
  if (contact.email !== null && old !== null && old.reason !== "bounced")
    await assertNotSuppressed(db, contact.email, workspaceId);
  await assertNotSuppressed(db, address, workspaceId);
  const [taken] = await db.forWorkspace(workspaceId).select(contacts, {
    where: eq(contacts.email, address),
    limit: 1,
  });
  if (taken !== undefined)
    throw new AppError(CONTACT_ERRORS.addressTaken, { details: { contactId: taken.id } });
}

/** The queries that check the new address and keep it as the contact's only one. */
async function addressQueries(
  context: EditContext,
  workspace: ScopedRepository,
  contact: ContactRow,
  address: string,
  source: "import" | "agent",
): Promise<ScopedQuery<unknown>[]> {
  const existing = await emailRowOf(workspace, address);
  const result = await runChecks(
    { mx: memoizedMx(await context.resolver()) },
    {
      address,
      source,
      pattern: "none",
      ...(existing === null ? {} : { last: existing.checks }),
    },
  );
  const now = context.runtime.now();
  return [
    // The new address's own row goes too, whoever it was of, and is written afresh.
    workspace.delete(contactEmails, eq(contactEmails.contactId, contact.id)),
    workspace.delete(contactEmails, eq(contactEmails.address, address)),
    saveEmailQuery(workspace, null, {
      address,
      contactId: contact.id,
      companyId: contact.companyId,
      domain: address.slice(address.lastIndexOf("@") + 1),
      source,
      sourceDetail: null,
      pattern: null,
      status: result.status,
      reason: result.reason,
      checks: result.checks,
      foundAt: now,
      checkedAt: now,
      runId: null,
    }),
  ];
}

/** Brings the contact's running sequences up to date with the new name and time zone. */
async function enrollmentQueries(
  workspace: ScopedRepository,
  before: ContactRow,
  after: ContactRow,
  live: readonly EnrollmentRow[],
): Promise<ScopedQuery<unknown>[]> {
  if (live.length === 0) return [];
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, before.companyId),
    limit: 1,
  });
  const facts = { name: company?.name ?? null, domain: company?.domain ?? "" };
  const old = dataValuesOf({ contact: before, company: facts });
  const next = dataValuesOf({ contact: after, company: facts });
  return live.map((row) => {
    const data = { ...row.values.data };
    for (const [slot, value] of Object.entries(next))
      if ((data[slot] ?? null) === old[slot]) data[slot] = value;
    return workspace.update(
      enrollments,
      {
        name: row.name === before.name ? after.name : row.name,
        timeZone:
          after.timeZone !== null && after.timeZone !== before.timeZone
            ? after.timeZone
            : row.timeZone,
        values: { ...row.values, data },
      },
      and(eq(enrollments.id, row.id), inArray(enrollments.status, ["active", "paused"])),
    );
  });
}

export async function editContact(
  context: EditContext,
  workspaceId: Id<"ws">,
  contactId: string,
  changes: ContactChanges,
  { byAgent }: EditOptions,
): Promise<EditedContact> {
  const { runtime, logger } = context;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const [contact] = await workspace.select(contacts, {
    where: eq(contacts.id, contactId),
    limit: 1,
  });
  if (contact === undefined) throw new AppError(CONTACT_ERRORS.notFound);
  const email =
    changes.email === undefined ? contact.email : normalizeAddress(changes.email.toLowerCase());
  if (changes.email !== undefined && email === null)
    throw new AppError(CONTACT_ERRORS.invalidAddress);
  const renamed = changes.name !== undefined && changes.name !== contact.name;
  const fields = {
    name: changes.name ?? contact.name,
    firstName:
      changes.firstName !== undefined ? changes.firstName : renamed ? null : contact.firstName,
    title: changes.title !== undefined ? changes.title : contact.title,
    timeZone: changes.timeZone ?? contact.timeZone,
    email,
  };
  const live = await liveEnrollments(workspace, contact.id);
  const moved = email !== null && email !== contact.email;
  const confirms =
    !byAgent &&
    !moved &&
    changes.email !== undefined &&
    email !== null &&
    (await emailRowOf(workspace, email))?.source === "agent";
  if (moved) await assertAddressAllowed(context, workspaceId, contact, email, live);
  const edited = { ...contact, ...fields, updatedAt: runtime.now() };
  const uow = workspace.unitOfWork();
  uow.add(workspace.update(contacts, fields, eq(contacts.id, contact.id)));
  for (const query of await enrollmentQueries(workspace, contact, edited, live)) uow.add(query);
  if (moved || confirms)
    for (const query of await addressQueries(
      context,
      workspace,
      contact,
      email,
      byAgent ? "agent" : "import",
    ))
      uow.add(query);
  await uow.commit();
  logger.info("contact edited", {
    contactId: contact.id,
    fields: Object.keys(changes),
    enrollments: live.length,
  });
  return { contact: edited, email: email === null ? null : await emailRowOf(workspace, email) };
}
