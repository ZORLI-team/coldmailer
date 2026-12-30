/**
 * Campaigns and company ownership (F-042, built by T-053).
 *
 * - `campaigns`: what a workspace runs: an offer, a persona at one of its
 *   versions, a sequence (one campaign per sequence, so a campaign's
 *   enrolments are its sequence's), A/B subject lines for the first email,
 *   the compliance footer (postal address and opt-out line) and its state:
 *   `draft` until it launches, then `active`, or `paused` (its enrolments
 *   wait where they are, AC-F042-4); `archived` once a person ends it
 *   (T-080): its enrolments stop, its company claims are released, its
 *   results stay, and it never launches, resumes or enrols again.
 * - `campaign_mailboxes`: the campaign's mailbox pool; each new enrolment
 *   sends from the pool's least busy mailbox, and a removed mailbox's
 *   enrolments move to another one (AC-F018-4).
 * - `company_claims`: the first campaign to enrol someone at a company holds
 *   it (AC-F042-2), keyed by the company's domain; other campaigns cannot
 *   enrol anyone there.
 * - `dnc_domains`: the workspace's do-not-contact domains, imported from a
 *   CSV or a CRM's export or added by hand (AC-F042-3); imports skip them and
 *   no campaign enrols or sends to them.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const STATUSES = ["draft", "active", "paused", "archived"] as const;
const DNC_SOURCES = ["csv", "crm", "manual"] as const;
export type CampaignStatus = (typeof STATUSES)[number];
export type DoNotContactSource = (typeof DNC_SOURCES)[number];

/** The compliance footer every email of the campaign ends with. */
export interface CampaignFooter {
  postalAddress: string;
  optOutLine: string;
}

export const campaigns = sqliteTable(
  "campaigns",
  {
    ...scopeColumns(),
    /** A `cmp_` id. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** The `ofr_` offer it sells, or null (then the persona's offer). */
    offerId: text("offer_id"),
    personaId: text("persona_id").notNull(),
    personaVersion: integer("persona_version").notNull(),
    sequenceId: text("sequence_id").notNull(),
    /** First-email subject lines tested against each other; empty uses the sequence's own. */
    subjects: text("subjects", { mode: "json" }).$type<string[]>().notNull(),
    footer: text("footer", { mode: "json" }).$type<CampaignFooter>(),
    status: text("status", { enum: STATUSES }).notNull(),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    launchedAt: integer("launched_at"),
    launchedBy: text("launched_by"),
    pausedAt: integer("paused_at"),
    /** The last day its emails may leave, `YYYY-MM-DD` in the recipient's time zone; null when it goes on (CR-260). */
    endsOn: text("ends_on"),
    /** When and by whom it was archived (T-080). */
    archivedAt: integer("archived_at"),
    archivedBy: text("archived_by"),
  },
  (table) => [
    index("campaigns_workspace_id").on(table.workspaceId, table.id),
    // One campaign at a time per sequence; an archived one gives it up (CR-123, FLOW-8).
    uniqueIndex("campaigns_workspace_live_sequence")
      .on(table.workspaceId, table.sequenceId)
      .where(sql`${table.status} != 'archived'`),
    index("campaigns_workspace_persona").on(table.workspaceId, table.personaId),
    index("campaigns_workspace_offer").on(table.workspaceId, table.offerId),
  ],
);

export const campaignMailboxes = sqliteTable(
  "campaign_mailboxes",
  {
    ...scopeColumns(),
    campaignId: text("campaign_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    addedBy: text("added_by").notNull(),
  },
  (table) => [
    uniqueIndex("campaign_mailboxes_workspace_campaign_mailbox").on(
      table.workspaceId,
      table.campaignId,
      table.mailboxId,
    ),
    index("campaign_mailboxes_workspace_mailbox").on(table.workspaceId, table.mailboxId),
  ],
);

export const companyClaims = sqliteTable(
  "company_claims",
  {
    ...scopeColumns(),
    /** The company's domain, lower case: the key two campaigns could share. */
    companyDomain: text("company_domain").notNull(),
    companyId: text("company_id"),
    campaignId: text("campaign_id").notNull(),
    /** The enrolment that claimed it. */
    enrollmentId: text("enrollment_id"),
    claimedBy: text("claimed_by").notNull(),
  },
  (table) => [
    uniqueIndex("company_claims_workspace_domain").on(table.workspaceId, table.companyDomain),
    index("company_claims_workspace_company").on(table.workspaceId, table.companyId),
    index("company_claims_workspace_campaign").on(table.workspaceId, table.campaignId),
  ],
);

export const dncDomains = sqliteTable(
  "dnc_domains",
  {
    ...scopeColumns(),
    /** Lower case, without `www.` (`normalizeDomain`). */
    domain: text("domain").notNull(),
    source: text("source", { enum: DNC_SOURCES }).notNull(),
    addedBy: text("added_by").notNull(),
  },
  (table) => [uniqueIndex("dnc_domains_workspace_domain").on(table.workspaceId, table.domain)],
);
