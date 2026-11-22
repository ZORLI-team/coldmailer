/**
 * What imported people give the rest of the product:
 *
 * - the outreach filter's `contacts` lookup (CR-050): mail from an imported
 *   person's address is outreach, and a new thread names them and their
 *   company;
 * - the drafting `contact` source (layer 6, CR-054): their name, title and
 *   time zone;
 * - `contactTimeZone` (CR-059): the IANA time zone enrolments use for the
 *   send window, when the person has one.
 *
 * They are registered from the route registry.
 */
import type { Id } from "@ce/core/ids";
import type { ScopedRepository } from "@ce/db";
import type { SourceAnswers, SourceRequest } from "../drafting/index.ts";
import type { DirectoryLookup, KnownParty } from "../inbound/directory.ts";
import { findContact } from "./companies.ts";

export const contactDirectory: DirectoryLookup = Object.freeze({
  name: "contacts",
  async find(workspace: ScopedRepository, address: string): Promise<KnownParty | null> {
    const contact = await findContact(workspace, { email: address });
    if (contact === null) return null;
    return { contactId: contact.id as Id<"ct">, companyId: contact.companyId as Id<"co"> };
  },
});

/** The contact layer of a reply draft: the thread's person, else the person with the prospect's address. */
export async function contactSource(
  request: SourceRequest,
): Promise<SourceAnswers["contact"] | null> {
  const contact =
    (await findContact(request.repository, { id: request.contactId })) ??
    (await findContact(request.repository, { email: request.prospectAddress }));
  if (contact === null) return null;
  return { name: contact.name, title: contact.title, timezone: contact.timeZone, outcomes: [] };
}

/** The person's IANA time zone, for the send window of their enrolments; null when not known. */
export async function contactTimeZone(
  workspace: ScopedRepository,
  address: string,
): Promise<string | null> {
  return (await findContact(workspace, { email: address }))?.timeZone ?? null;
}
