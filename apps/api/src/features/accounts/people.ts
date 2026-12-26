/**
 * The people of a message, for linking it to its company (CR-124): the
 * outside addresses it was from, to and copied to, the names their headers
 * give, and the plan for the companies and contacts they need: a company
 * made from the prospect's domain when the workspace has none, and a
 * contact for each new business address at a company the workspace keeps.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  accountIntroductions,
  accountRelationships,
  companies,
  contacts,
  eq,
  inJsonList,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { MailHeaders } from "../triage/rules.ts";
import { companyDomainOf } from "../sequences/company.ts";
import { nameFromDomain } from "./directory.ts";
import type { Person } from "./introductions.ts";

/** The display names the From, To and Cc headers give, by lower-case address. */
export function namesOf(headers: MailHeaders | undefined): Map<string, string> {
  const names = new Map<string, string>();
  const values = ["from", "to", "cc"].flatMap((name) => headers?.get(name) ?? []);
  for (const value of values)
    for (const match of value.matchAll(/(?:^|,)\s*"?([^",<]*?)"?\s*<([^>\s]+@[^>\s]+)>/g)) {
      const [, name = "", address = ""] = match;
      if (name.trim() !== "") names.set(address.toLowerCase(), name.trim());
    }
  return names;
}

export interface PeoplePlan {
  /** The contact id of each business address the workspace now knows. */
  readonly contactIds: ReadonlyMap<string, string>;
  /** The contact id this plan made for each new address, in case another batch made it first. */
  readonly invented: ReadonlyMap<string, string>;
  /** The company made from a domain in this plan, if any: its id and domain. */
  readonly created: { readonly id: Id<"co">; readonly domain: string } | null;
  /** The company id of each domain the workspace keeps (or now makes). */
  readonly companyIds: ReadonlyMap<string, string>;
}

/** Those of `addresses` whose person was deleted from the instance (F-052). */
export type DeletedAmong = (addresses: readonly string[]) => Promise<ReadonlySet<string>>;

export interface PeopleRequest {
  readonly addresses: readonly string[];
  /** Make a company from this domain when the workspace has none. */
  readonly makeCompanyFor: string | null;
  readonly names: ReadonlyMap<string, string>;
  /** Which of these addresses belong to deleted people, who are never made a contact again (CR-223). */
  readonly deleted?: DeletedAmong | undefined;
}

/** The companies and contacts `addresses` need, added to `add`; reads first, writes in the batch. */
export async function planPeople(
  repository: ScopedRepository,
  add: (query: ScopedQuery<unknown>) => void,
  request: PeopleRequest,
): Promise<PeoplePlan> {
  const business = request.addresses.filter((address) => companyDomainOf(address) !== null);
  const domains = [
    ...new Set([
      ...business.map((address) => companyDomainOf(address) ?? ""),
      ...(request.makeCompanyFor === null ? [] : [request.makeCompanyFor]),
    ]),
  ];
  const [known, firms] = await Promise.all([
    business.length === 0
      ? []
      : repository.select(contacts, { where: inJsonList(contacts.email, business) }),
    domains.length === 0
      ? []
      : repository.select(companies, { where: inJsonList(companies.domain, domains) }),
  ]);
  const companyIds = new Map(firms.map((firm) => [firm.domain, firm.id]));
  let created: PeoplePlan["created"] = null;
  const domain = request.makeCompanyFor;
  if (domain !== null && !companyIds.has(domain)) {
    created = { id: newId("co"), domain };
    companyIds.set(domain, created.id);
    add(
      repository.insert(
        companies,
        {
          id: created.id,
          name: nameFromDomain(domain),
          domain,
          employees: null,
          industry: null,
          location: null,
          status: "new",
          source: "mail",
          importId: null,
          addedBy: "system",
        },
        { ignoreConflicts: true },
      ),
    );
  }
  const contactIds = new Map(known.map((contact) => [contact.email ?? "", contact.id]));
  const invented = new Map<string, string>();
  const fresh = business.filter((address) => !contactIds.has(address));
  const deleted =
    request.deleted === undefined || fresh.length === 0
      ? new Set<string>()
      : await request.deleted(fresh);
  for (const address of fresh) {
    if (deleted.has(address)) continue;
    const companyId = companyIds.get(companyDomainOf(address) ?? "");
    if (contactIds.has(address) || companyId === undefined) continue;
    const id = newId("ct");
    contactIds.set(address, id);
    invented.set(address, id);
    const name = request.names.get(address) ?? null;
    add(
      repository.insert(
        contacts,
        {
          id,
          companyId,
          email: address,
          name,
          firstName: name?.split(/\s+/)[0] ?? null,
          title: null,
          timeZone: null,
          status: "new",
          importId: null,
          addedBy: "system",
        },
        { ignoreConflicts: true },
      ),
    );
  }
  return { contactIds, invented, created, companyIds };
}

/** The company id of `domain` as the batch leaves it, for rows written with a guessed one. */
export function companyIdOf(repository: ScopedRepository, domain: string) {
  return repository.first(companies, companies.id, { where: eq(companies.domain, domain) });
}

/** The plan's contacts at `companyId`, with the names the headers give, to match introductions by. */
export function plannedPeople(
  plan: PeoplePlan,
  names: ReadonlyMap<string, string>,
  companyId: string,
): Person[] {
  return [...plan.contactIds]
    .filter(([address]) => plan.companyIds.get(companyDomainOf(address) ?? "") === companyId)
    .map(([address, id]) => ({ id, name: names.get(address) ?? null, firstName: null }));
}

/** Rows a batch wrote with the company id it made, in case another batch made it first. */
export function settleCreated(
  repository: ScopedRepository,
  add: (query: ScopedQuery<unknown>) => void,
  plan: PeoplePlan,
): void {
  if (plan.created === null) return;
  const companyId = companyIdOf(repository, plan.created.domain);
  const guessed = plan.created.id;
  add(repository.update(contacts, { companyId }, eq(contacts.companyId, guessed)));
  for (const table of [accountCommitments, accountRelationships, accountIntroductions])
    add(repository.update(table, { companyId }, eq(table.companyId, guessed)));
}

/**
 * Rows a batch wrote with a contact id it made, pointed at the contact the
 * address really has (CR-139): when another batch added the address first,
 * this batch's contact was not written and its id names no one. A
 * relationship both batches recorded then collides, which fails the batch
 * and retries the event, and the retry reads the contact.
 */
export function settleInvented(
  repository: ScopedRepository,
  add: (query: ScopedQuery<unknown>) => void,
  plan: PeoplePlan,
): void {
  for (const [address, guessed] of plan.invented) {
    const contactId = repository.first(contacts, contacts.id, {
      where: eq(contacts.email, address),
    });
    for (const table of [accountCommitments, accountCommitmentSuggestions])
      add(repository.update(table, { contactId }, eq(table.contactId, guessed)));
    add(
      repository.update(
        accountRelationships,
        { contactId },
        eq(accountRelationships.contactId, guessed),
      ),
    );
    add(
      repository.update(
        accountRelationships,
        { relatedContactId: contactId },
        eq(accountRelationships.relatedContactId, guessed),
      ),
    );
    add(
      repository.update(
        accountIntroductions,
        { introducedBy: contactId },
        eq(accountIntroductions.introducedBy, guessed),
      ),
    );
  }
}
