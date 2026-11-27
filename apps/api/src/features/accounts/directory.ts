/**
 * Same domain, same company (CR-124): the outreach filter's `company_domains`
 * lookup knows any business address at a company the workspace keeps, so a
 * new thread with someone there is linked to the company even before they
 * are a contact (a CEO the manager introduced); a known contact names
 * themselves and their company. Personal mail domains name no company.
 */
import type { Id } from "@ce/core/ids";
import { companies, eq, type Row, type ScopedRepository } from "@ce/db";
import { findContact } from "../import/companies.ts";
import type { DirectoryLookup, KnownParty } from "../inbound/directory.ts";
import { companyDomainOf } from "../sequences/company.ts";

export type CompanyRow = Row<typeof companies>;

/** The workspace's company with this domain (lower case), or null. */
export async function companyWithDomain(
  workspace: ScopedRepository,
  domain: string,
): Promise<CompanyRow | null> {
  const [row] = await workspace.select(companies, {
    where: eq(companies.domain, domain),
    limit: 1,
  });
  return row ?? null;
}

/** A company's name until research names it: `Acme Labs` for `acme-labs.co.uk`. */
export function nameFromDomain(domain: string): string {
  const label = domain.split(".")[0] ?? domain;
  return label
    .split(/[-_]+/)
    .filter((word) => word !== "")
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

export const companyDomainDirectory: DirectoryLookup = Object.freeze({
  name: "company_domains",
  async find(workspace: ScopedRepository, address: string): Promise<KnownParty | null> {
    const contact = await findContact(workspace, { email: address });
    if (contact !== null)
      return { contactId: contact.id as Id<"ct">, companyId: contact.companyId as Id<"co"> };
    const domain = companyDomainOf(address);
    if (domain === null) return null;
    const company = await companyWithDomain(workspace, domain);
    return company === null ? null : { contactId: null, companyId: company.id as Id<"co"> };
  },
});
