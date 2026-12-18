/**
 * What the sequence engine reads of the campaign that runs a sequence
 * (F-042, T-053), straight from the campaigns' rows (a sequence belongs to
 * at most one campaign):
 *
 * - its state: a draft or paused campaign holds its enrolments where they
 *   are, and launching or resuming it wakes them (AC-F042-4);
 * - its A/B subject lines: an enrolment's first email takes the one its id
 *   picks, so the lines are spread evenly and the pick never changes;
 * - its compliance footer: the postal address and the opt-out line, added
 *   to every email as data slots (never read as a template);
 * - its do-not-contact domains: no step goes to a domain on the list
 *   (AC-F042-3).
 */
import { CAMPAIGN_MAILBOXES_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  asc,
  desc,
  gte,
  isNull,
  lte,
  ne,
  or,
  campaignMailboxes,
  countAll,
  campaigns,
  dncDomains,
  enrollments,
  eq,
  inArray,
  type CampaignFooter,
  type Database,
  type Row,
  inJsonList,
} from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { SEQUENCE_ERRORS } from "./errors.ts";
import { workspaceFooter } from "./settings.ts";

export type CampaignRow = Row<typeof campaigns>;

/** The data slots the footer fills; the names cannot clash with a template's own slots. */
export const FOOTER_SLOTS = Object.freeze({
  optOut: "campaign_footer_opt_out",
  address: "campaign_footer_address",
});

/** The campaign running the sequence now: archived ones give it up (CR-123, FLOW-8). */
export async function campaignOfSequence(
  db: Database,
  workspaceId: Id<"ws">,
  sequenceId: string,
): Promise<CampaignRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(campaigns, {
    where: and(eq(campaigns.sequenceId, sequenceId), ne(campaigns.status, "archived")),
    limit: 1,
  });
  return row ?? null;
}

/**
 * How to find the campaign an enrolment was made for, now that a sequence
 * may serve another campaign once the first is archived (CR-123, FLOW-8):
 * the newest campaign of its sequence made before it and not archived
 * before it.
 */
export function enrollmentCampaign(enrollment: {
  readonly sequenceId: string;
  readonly createdAt: number;
}) {
  return {
    where: and(
      eq(campaigns.sequenceId, enrollment.sequenceId),
      lte(campaigns.createdAt, enrollment.createdAt),
      or(isNull(campaigns.archivedAt), gte(campaigns.archivedAt, enrollment.createdAt)),
    ),
    orderBy: [desc(campaigns.createdAt)],
    limit: 1,
  };
}

/** Whether the campaign holds its enrolments: it is a draft, or paused. */
export function campaignHolds(campaign: CampaignRow | null): boolean {
  return campaign !== null && campaign.status !== "active";
}

/** Which of `count` subject lines an enrolment's first email uses: fixed by its id. */
export function subjectVariantOf(enrollmentId: string, count: number): number {
  if (count <= 1) return 0;
  let sum = 0;
  for (const character of enrollmentId) sum += character.charCodeAt(0);
  return sum % count;
}

/** The first email's subject template for this enrolment, or null for the sequence's own. */
export function campaignSubject(campaign: CampaignRow | null, enrollmentId: string): string | null {
  const subjects = campaign?.subjects ?? [];
  if (subjects.length === 0) return null;
  return subjects[subjectVariantOf(enrollmentId, subjects.length)] ?? null;
}

/** The body with the footer's slots after it, and their values; unchanged without a footer. */
export function withFooter(
  body: string,
  footer: CampaignFooter | null,
): { body: string; data: Record<string, string> } {
  if (footer === null) return { body, data: {} };
  return {
    body: `${body}\n\n{{${FOOTER_SLOTS.optOut}}}\n{{${FOOTER_SLOTS.address}}}`,
    data: {
      [FOOTER_SLOTS.optOut]: footer.optOutLine,
      [FOOTER_SLOTS.address]: footer.postalAddress,
    },
  };
}

/** Whether the domain is on the workspace's do-not-contact list. */
export async function onDoNotContact(
  db: Database,
  workspaceId: Id<"ws">,
  domain: string | null,
): Promise<boolean> {
  if (domain === null) return false;
  const rows = await db.forWorkspace(workspaceId).select(dncDomains, {
    where: eq(dncDomains.domain, domain.toLowerCase()),
    limit: 1,
  });
  return rows.length > 0;
}

/** The mailbox ids of the campaign's pool. */
export async function campaignPool(
  db: Database,
  workspaceId: Id<"ws">,
  campaignId: string,
): Promise<string[]> {
  const rows = await db.forWorkspace(workspaceId).select(campaignMailboxes, {
    where: eq(campaignMailboxes.campaignId, campaignId),
  });
  return rows.map((row) => row.mailboxId);
}

/**
 * The pool mailbox a new or moved enrolment of the campaign sends from: of
 * the pool's mailboxes that can send (`usable`), leaving out `except`, the
 * one with the fewest running or waiting enrolments (counted by D1, one row
 * per mailbox, however many there are), the first added on a tie; null when
 * none can.
 */
export async function poolMailbox(
  db: Database,
  workspaceId: Id<"ws">,
  campaignId: string,
  options: {
    readonly except?: string;
    readonly usable: (mailboxId: Id<"mbx">) => Promise<boolean>;
  },
): Promise<Id<"mbx"> | null> {
  const workspace = db.forWorkspace(workspaceId);
  const pool = await workspace.select(campaignMailboxes, {
    where: eq(campaignMailboxes.campaignId, campaignId),
    orderBy: [asc(campaignMailboxes.createdAt), asc(campaignMailboxes.mailboxId)],
    limit: CAMPAIGN_MAILBOXES_MAX,
  });
  const candidates: Id<"mbx">[] = [];
  for (const entry of pool) {
    const id = entry.mailboxId as Id<"mbx">;
    if (id !== options.except && (await options.usable(id))) candidates.push(id);
  }
  if (candidates.length === 0) return null;
  const counted = await workspace.aggregate(
    enrollments,
    { mailboxId: enrollments.mailboxId, running: countAll },
    {
      where: and(
        inJsonList(enrollments.mailboxId, candidates),
        inArray(enrollments.status, ["active", "paused"]),
      ),
      groupBy: [enrollments.mailboxId],
    },
  );
  const load = new Map(counted.map((row) => [row.mailboxId, row.running]));
  let best: Id<"mbx"> | null = null;
  for (const id of candidates)
    if (best === null || (load.get(id) ?? 0) < (load.get(best) ?? 0)) best = id;
  return best;
}

/**
 * Refuses an enrolment outside a campaign when the workspace has no
 * compliance footer: its emails would leave without a postal address and an
 * opt-out line (CR-123, FLOW-2). A campaign's enrolments carry its footer,
 * and its launch checks ask for one.
 */
export async function assertFooterFor(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  sequenceId: string,
): Promise<void> {
  if ((await campaignOfSequence(runtime.db, workspaceId, sequenceId)) !== null) return;
  if ((await workspaceFooter(runtime, logger, workspaceId)) !== null) return;
  throw new AppError(SEQUENCE_ERRORS.footerRequired, { details: { sequenceId } });
}
