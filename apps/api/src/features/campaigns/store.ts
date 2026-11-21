/**
 * Reading campaigns, their pools, company claims and do-not-contact domains
 * through the scoped repository (F-042). Lists are paged by id (ULIDs sort
 * by time), CAMPAIGNS_PAGE_SIZE rows a page; every query names the
 * workspace and is served by an index led by `workspace_id`.
 */
import { CAMPAIGN_MAILBOXES_MAX, CAMPAIGNS_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  asc,
  campaignMailboxes,
  campaigns,
  companyClaims,
  desc,
  dncDomains,
  eq,
  gt,
  inArray,
  inJsonList,
  lt,
  type Database,
  type Row,
  type ScopedRepository,
} from "@ce/db";

export type CampaignRow = Row<typeof campaigns>;
export type PoolRow = Row<typeof campaignMailboxes>;
export type ClaimRow = Row<typeof companyClaims>;
export type DncRow = Row<typeof dncDomains>;

export async function findCampaign(
  db: Database,
  workspaceId: Id<"ws">,
  campaignId: string,
): Promise<CampaignRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(campaigns, {
    where: eq(campaigns.id, campaignId),
    limit: 1,
  });
  return row ?? null;
}

/** A page of the workspace's campaigns, newest first, before the id `before`. */
export async function campaignPage(
  db: Database,
  workspaceId: Id<"ws">,
  before: string | null,
): Promise<CampaignRow[]> {
  return await db.forWorkspace(workspaceId).select(campaigns, {
    ...(before === null ? {} : { where: lt(campaigns.id, before) }),
    orderBy: [desc(campaigns.id)],
    limit: CAMPAIGNS_PAGE_SIZE,
  });
}

/** The campaigns that target a persona, newest first. */
export async function campaignsOfPersona(
  db: Database,
  workspaceId: Id<"ws">,
  personaId: string,
): Promise<CampaignRow[]> {
  return await db.forWorkspace(workspaceId).select(campaigns, {
    where: eq(campaigns.personaId, personaId),
    orderBy: [desc(campaigns.id)],
    limit: CAMPAIGNS_PAGE_SIZE,
  });
}

/** The campaign's pool, in the order its mailboxes were added. */
export async function poolOf(
  db: Database,
  workspaceId: Id<"ws">,
  campaignId: string,
): Promise<PoolRow[]> {
  return await db.forWorkspace(workspaceId).select(campaignMailboxes, {
    where: eq(campaignMailboxes.campaignId, campaignId),
    orderBy: [asc(campaignMailboxes.createdAt), asc(campaignMailboxes.mailboxId)],
    limit: CAMPAIGN_MAILBOXES_MAX,
  });
}

/** Who holds the company with this domain, if anyone. */
export async function claimOf(
  workspace: ScopedRepository,
  companyDomain: string,
): Promise<ClaimRow | null> {
  const [row] = await workspace.select(companyClaims, {
    where: eq(companyClaims.companyDomain, companyDomain),
    limit: 1,
  });
  return row ?? null;
}

/** The claims on these companies, by company id. */
export async function claimsOfCompanies(
  workspace: ScopedRepository,
  companyIds: readonly string[],
): Promise<ClaimRow[]> {
  if (companyIds.length === 0) return [];
  return await workspace.select(companyClaims, {
    where: inJsonList(companyClaims.companyId, [...new Set(companyIds)]),
  });
}

/** The campaigns with these ids. */
export async function campaignsById(
  workspace: ScopedRepository,
  ids: readonly string[],
): Promise<CampaignRow[]> {
  if (ids.length === 0) return [];
  return await workspace.select(campaigns, { where: inArray(campaigns.id, [...new Set(ids)]) });
}

/** A page of the do-not-contact domains, in domain order, after `after`. */
export async function dncPage(
  workspace: ScopedRepository,
  after: string | null,
): Promise<DncRow[]> {
  return await workspace.select(dncDomains, {
    ...(after === null ? {} : { where: gt(dncDomains.domain, after) }),
    orderBy: [asc(dncDomains.domain)],
    limit: CAMPAIGNS_PAGE_SIZE,
  });
}

/** Which of these domains (lower case) are on the list. */
export async function dncAmong(
  workspace: ScopedRepository,
  domains: readonly string[],
): Promise<Set<string>> {
  if (domains.length === 0) return new Set();
  const rows = await workspace.select(dncDomains, {
    where: inJsonList(dncDomains.domain, [...new Set(domains)]),
  });
  return new Set(rows.map((row) => row.domain));
}
