/**
 * Who the inbox is talking to (CR-057), and companies the workspace works:
 *
 * - `prospectDirectory`: the names of contacts and companies by id, and the
 *   campaign holding each company, so the inbox can name its rows and fill
 *   its context pane (the thread rows carry only ids);
 * - `claimedCompanyDirectory`: an outreach-filter lookup (CR-050) that knows
 *   any address at a company a campaign holds, so a colleague's first email
 *   to us opens a thread on that company.
 */
import { companyDomainOf } from "../sequences/index.ts";
import { companies, contacts, inJsonList, type ScopedRepository } from "@ce/db";
import type { Id } from "@ce/core/ids";
import type { DirectoryLookup } from "../inbound/directory.ts";
import { campaignsById, claimOf, claimsOfCompanies } from "./store.ts";

export interface ProspectDirectory {
  readonly contacts: {
    id: string;
    companyId: string;
    name: string | null;
    title: string | null;
    timeZone: string | null;
  }[];
  readonly companies: {
    id: string;
    name: string | null;
    domain: string;
    employees: number | null;
    location: string | null;
    campaign: { id: string; name: string; status: string } | null;
  }[];
}

export async function prospectDirectory(
  workspace: ScopedRepository,
  ids: { contactIds: readonly string[]; companyIds: readonly string[] },
): Promise<ProspectDirectory> {
  const people =
    ids.contactIds.length === 0
      ? []
      : await workspace.select(contacts, { where: inJsonList(contacts.id, [...ids.contactIds]) });
  const companyIds = [...new Set([...ids.companyIds, ...people.map((person) => person.companyId)])];
  const firms =
    companyIds.length === 0
      ? []
      : await workspace.select(companies, { where: inJsonList(companies.id, companyIds) });
  const claims = await claimsOfCompanies(workspace, companyIds);
  const running = new Map(
    (
      await campaignsById(
        workspace,
        claims.map((claim) => claim.campaignId),
      )
    ).map((row) => [row.id, row]),
  );
  const holder = new Map(claims.map((claim) => [claim.companyId, running.get(claim.campaignId)]));
  return {
    contacts: people.map((person) => ({
      id: person.id,
      companyId: person.companyId,
      name: person.name,
      title: person.title,
      timeZone: person.timeZone,
    })),
    companies: firms.map((firm) => {
      const campaign = holder.get(firm.id);
      return {
        id: firm.id,
        name: firm.name,
        domain: firm.domain,
        employees: firm.employees,
        location: firm.location,
        campaign:
          campaign === undefined
            ? null
            : { id: campaign.id, name: campaign.name, status: campaign.status },
      };
    }),
  };
}

export const claimedCompanyDirectory: DirectoryLookup = Object.freeze({
  name: "claimed_companies",
  async find(workspace: ScopedRepository, address: string) {
    const domain = companyDomainOf(address);
    if (domain === null) return null;
    const claim = await claimOf(workspace, domain);
    if (claim === null) return null;
    return { contactId: null, companyId: (claim.companyId ?? null) as Id<"co"> | null };
  },
});
