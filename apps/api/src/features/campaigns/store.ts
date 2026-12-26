/**
 * Reading campaigns, their pools, company claims and do-not-contact domains
 * through the scoped repository (F-042). Lists are paged by id (ULIDs sort
 * by time), CAMPAIGNS_PAGE_SIZE rows a page; every query names the
 * workspace and is served by an index led by `workspace_id`.
 */
import {
  CAMPAIGN_MAILBOXES_MAX,
  CAMPAIGN_TEXT_MAX_CHARACTERS,
  CAMPAIGNS_PAGE_SIZE,
} from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  asc,
  campaignMailboxes,
  campaigns,
  companyClaims,
  desc,
  dncDomains,
  eq,
  inJsonList,
  type Database,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { dncCovered } from "../sequences/dnc-match.ts";
import { afterValue, anyOf, byCreation, defineList } from "../../http/lists/index.ts";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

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

/** The workspace's campaigns, newest first. */
export const CAMPAIGNS = defineList({
  sorts: byCreation(campaigns.id),
  defaultSort: "-createdAt",
  filters: {
    status: anyOf(
      campaigns.status,
      z.enum(campaigns.status.enumValues),
      "Only campaigns in this state.",
    ),
    personaId: anyOf(
      campaigns.personaId,
      z.string().regex(idPattern("prs")),
      "Only campaigns to this persona.",
    ),
    offerId: anyOf(
      campaigns.offerId,
      z.string().regex(idPattern("ofr")),
      "Only campaigns with this offer.",
    ),
  },
  countable: true,
  pageSize: CAMPAIGNS_PAGE_SIZE,
  legacy: afterValue("before", z.string().regex(idPattern("cmp"))),
});

/** The do-not-contact domains, by domain. */
export const DNC_DOMAINS = defineList({
  sorts: { domain: [{ field: "domain", column: dncDomains.domain }] },
  defaultSort: "domain",
  countable: true,
  filters: {},
  pageSize: CAMPAIGNS_PAGE_SIZE,
  legacy: afterValue("after", z.string().max(CAMPAIGN_TEXT_MAX_CHARACTERS)),
});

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
  return await workspace.select(campaigns, { where: inJsonList(campaigns.id, [...new Set(ids)]) });
}

/** Which of these domains (lower case) the list covers, itself or by a parent domain (CR-139). */
export async function dncAmong(
  workspace: ScopedRepository,
  domains: readonly string[],
): Promise<Set<string>> {
  return await dncCovered(workspace, domains);
}
