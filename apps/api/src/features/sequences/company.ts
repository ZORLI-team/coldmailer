/**
 * Which company an address belongs to, for "a reply from anyone at a company
 * stops every sequence there": its domain, lower case. Personal mail
 * domains name no company, so two people writing from the same webmail are
 * never one company; their enrolments stop only for themselves. Contacts
 * and companies with ids arrive with prospects (T-047) and campaigns
 * (T-053); until then the domain is the company.
 */
import { PERSONAL_DOMAINS } from "./personal-domains.ts";

/** The address trimmed and lower case, as enrolments keep it. */
export function normalizedAddress(address: string): string {
  return address.trim().toLowerCase();
}

/** The company domain of an address, or null for a personal mail domain. */
export function companyDomainOf(address: string): string | null {
  const normalized = normalizedAddress(address);
  const domain = normalized.slice(normalized.lastIndexOf("@") + 1);
  if (domain === "" || domain === normalized) return null;
  return PERSONAL_DOMAINS.has(domain) ? null : domain;
}
