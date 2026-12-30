/**
 * How the do-not-contact list matches (AC-F042-3, CR-139): a listed domain
 * covers its subdomains too (`acme.com` covers `eu.acme.com`), and a person
 * is checked by their address's domain, their company's domain and the
 * domain of the company record they belong to, so someone at a listed
 * company who mails from another domain is still left alone.
 */
import { hostOfSite, isSharedSite } from "@ce/adapters/addresses";
import { companies, dncDomains, eq, inJsonList, type ScopedRepository } from "@ce/db";

/** The domain and each parent with at least two labels: `a.b.c` gives `a.b.c` and `b.c`; a page on a shared site, the page and then its host's (CR-258). */
export function domainAndParents(domain: string): string[] {
  if (isSharedSite(domain)) return [domain, ...domainAndParents(hostOfSite(domain))];
  const labels = domain.trim().toLowerCase().split(".");
  return labels.slice(0, -1).map((_label, index) => labels.slice(index).join("."));
}

/** Which of `domains` (lower case) the list covers, by the domain itself or a parent. */
export async function dncCovered(
  workspace: ScopedRepository,
  domains: readonly string[],
): Promise<Set<string>> {
  const unique = [
    ...new Set(
      domains.map((domain) => (isSharedSite(domain) ? domain : domain.trim().toLowerCase())),
    ),
  ];
  if (unique.length === 0) return new Set();
  const candidates = [...new Set(unique.flatMap(domainAndParents))];
  const rows = await workspace.select(dncDomains, {
    where: inJsonList(dncDomains.domain, candidates),
  });
  const listed = new Set(rows.map((row) => row.domain));
  return new Set(
    unique.filter((domain) => domainAndParents(domain).some((each) => listed.has(each))),
  );
}

/** The domain of the workspace's company record, or null. */
export async function companyRecordDomain(
  workspace: ScopedRepository,
  companyId: string | null,
): Promise<string | null> {
  if (companyId === null) return null;
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, companyId),
    limit: 1,
  });
  return company?.domain ?? null;
}

/** Whether the list covers this person: by their address, their company domain or company record. */
export async function personOnDoNotContact(
  workspace: ScopedRepository,
  person: { address: string; companyDomain: string | null; companyId: string | null },
): Promise<boolean> {
  const domains = [
    person.address.slice(person.address.lastIndexOf("@") + 1),
    person.companyDomain,
    await companyRecordDomain(workspace, person.companyId),
  ].filter((domain): domain is string => domain !== null && domain !== "");
  return (await dncCovered(workspace, domains)).size > 0;
}
