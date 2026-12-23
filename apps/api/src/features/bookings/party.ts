/**
 * Whom a booking is about (CR-158). `partyOf` finds the attendee the
 * workspace knows: first a person it knows by address (a contact or
 * someone enrolled), then anyone at a known company's domain, so a
 * colleague who books counts for the company. `peopleOf` lists the
 * addresses and domains a meeting speaks for: everyone at the company, or
 * the person alone when no company is known (personal mail domains name none).
 */
import { BOOKING_ATTENDEES_MAX } from "@ce/core/constants";
import {
  companies,
  contactEmails,
  contacts,
  enrollments,
  eq,
  inJsonList,
  or,
  type meetings,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { companyDomainOf } from "../sequences/company.ts";

export interface Party {
  readonly address: string;
  readonly contactId: string | null;
  readonly companyId: string | null;
}

/** The first of `addresses` the workspace knows, or null when it knows none of them. */
export async function partyOf(
  repository: ScopedRepository,
  attendees: readonly string[],
): Promise<Party | null> {
  const addresses = attendees.slice(0, BOOKING_ATTENDEES_MAX);
  const domains = addresses.flatMap((address) => companyDomainOf(address) ?? []);
  if (addresses.length === 0) return null;
  const [people, emails, enrolled, known] = await Promise.all([
    repository.select(contacts, { where: inJsonList(contacts.email, addresses) }),
    repository.select(contactEmails, { where: inJsonList(contactEmails.address, addresses) }),
    repository.select(enrollments, {
      where: or(
        inJsonList(enrollments.address, addresses),
        inJsonList(enrollments.companyDomain, domains),
      ),
    }),
    repository.select(companies, { where: inJsonList(companies.domain, domains) }),
  ]);
  const companyAt = (address: string) => {
    const domain = companyDomainOf(address);
    return known.find((row) => row.domain === domain)?.id ?? null;
  };
  for (const address of addresses) {
    const contact = people.find((row) => row.email === address);
    const email = emails.find((row) => row.address === address);
    const own = enrolled.find((row) => row.address === address);
    if (contact === undefined && email === undefined && own === undefined) continue;
    return {
      address,
      contactId: contact?.id ?? email?.contactId ?? own?.contactId ?? null,
      companyId: contact?.companyId ?? email?.companyId ?? own?.companyId ?? companyAt(address),
    };
  }
  for (const address of addresses) {
    const domain = companyDomainOf(address);
    const companyId =
      companyAt(address) ??
      (domain === null
        ? null
        : (enrolled.find((row) => row.companyDomain === domain)?.companyId ?? null));
    const reached = domain !== null && enrolled.some((row) => row.companyDomain === domain);
    if (companyId !== null || reached) return { address, contactId: null, companyId };
  }
  return null;
}

export interface People {
  readonly addresses: readonly string[];
  readonly domains: readonly string[];
}

/** Everyone the meeting speaks for. */
export async function peopleOf(
  repository: ScopedRepository,
  meeting: Pick<Row<typeof meetings>, "address" | "companyId">,
): Promise<People> {
  const domain = companyDomainOf(meeting.address);
  const domains = domain === null ? [] : [domain];
  if (meeting.companyId === null) return { addresses: [meeting.address], domains };
  const [[company], people, emails] = await Promise.all([
    repository.select(companies, { where: eq(companies.id, meeting.companyId), limit: 1 }),
    repository.select(contacts, { where: eq(contacts.companyId, meeting.companyId) }),
    repository.select(contactEmails, { where: eq(contactEmails.companyId, meeting.companyId) }),
  ]);
  return {
    addresses: [
      ...new Set([
        meeting.address,
        ...people.flatMap((row) => row.email ?? []),
        ...emails.map((row) => row.address),
      ]),
    ],
    domains: [...new Set([...domains, ...(company === undefined ? [] : [company.domain])])],
  };
}

/** The enrolments of everyone the meeting speaks for. */
export function enrollmentsOf(people: People) {
  return or(
    inJsonList(enrollments.address, people.addresses),
    inJsonList(enrollments.companyDomain, people.domains),
  );
}
