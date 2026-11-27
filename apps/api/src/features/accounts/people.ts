/**
 * The people of a message, for linking it to its company (CR-124): the
 * outside addresses it was from, to and copied to, the names their headers
 * give, and the plan for the companies and contacts they need: a company
 * made from the prospect's domain when the workspace has none, and a
 * contact for each new business address at a company the workspace keeps.
 */
import { newId, type Id } from "@ce/core/ids";
import {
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
  /** The company made from a domain in this plan, if any: its id and domain. */
  readonly created: { readonly id: Id<"co">; readonly domain: string } | null;
  /** The company id of each domain the workspace keeps (or now makes). */
  readonly companyIds: ReadonlyMap<string, string>;
}

export interface PeopleRequest {
  readonly addresses: readonly string[];
  /** Make a company from this domain when the workspace has none. */
  readonly makeCompanyFor: string | null;
  readonly names: ReadonlyMap<string, string>;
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
  for (const address of business) {
    const companyId = companyIds.get(companyDomainOf(address) ?? "");
    if (contactIds.has(address) || companyId === undefined) continue;
    const id = newId("ct");
    contactIds.set(address, id);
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
  return { contactIds, created, companyIds };
}

/** The company id of `domain` as the batch leaves it, for rows written with a guessed one. */
export function companyIdOf(repository: ScopedRepository, domain: string) {
  return repository.first(companies, companies.id, { where: eq(companies.domain, domain) });
}
