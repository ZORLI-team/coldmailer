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
 *   to every email after its body (never read as a template, never linted);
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
  enrollments,
  eq,
  inArray,
  type Database,
  type Row,
  inJsonList,
} from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { isSignedIn, usableOrNull } from "../mailboxes/guard.ts";
import type { MailboxRow } from "../mailboxes/store.ts";
import { personOnDoNotContact } from "./dnc-match.ts";
import { SEQUENCE_ERRORS } from "./errors.ts";
import { workspaceFooter } from "./settings.ts";

export type CampaignRow = Row<typeof campaigns>;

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

/** The campaigns that ever ran these enrolments' sequences, for `campaignThatMade` (`campaign-window.ts`). */
export async function campaignsOfSequences(
  db: Database,
  workspaceId: Id<"ws">,
  enrolled: readonly { readonly sequenceId: string }[],
): Promise<CampaignRow[]> {
  const ids = [...new Set(enrolled.map(({ sequenceId }) => sequenceId))];
  if (ids.length === 0) return [];
  return await db
    .forWorkspace(workspaceId)
    .select(campaigns, { where: inJsonList(campaigns.sequenceId, ids) });
}

/**
 * The campaign an enrolment was made for, archived or not; null outside a
 * campaign. The engine reads this one, not the sequence's current campaign,
 * so an archived campaign's enrolments stop rather than send on without
 * its footer, and never take on a newer campaign's (CR-139).
 */
export async function campaignOfEnrollment(
  db: Database,
  workspaceId: Id<"ws">,
  enrollment: { readonly sequenceId: string; readonly createdAt: number },
): Promise<CampaignRow | null> {
  const [row] = await db
    .forWorkspace(workspaceId)
    .select(campaigns, enrollmentCampaign(enrollment));
  return row ?? null;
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

/** Whether the workspace's do-not-contact list covers the enrolled person (`dnc-match.ts`). */
export async function onDoNotContact(
  db: Database,
  workspaceId: Id<"ws">,
  person: { address: string; companyDomain: string | null; companyId: string | null },
): Promise<boolean> {
  return await personOnDoNotContact(db.forWorkspace(workspaceId), person);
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
 * the pool's mailboxes that can send, leaving out `except`, the one with
 * the fewest running or waiting enrolments (counted by D1, one row per
 * mailbox, however many there are), the first added on a tie; null when
 * none can. One that must be reconnected first is chosen only when every
 * one must (CR-220).
 */
export async function poolMailbox(
  db: Database,
  workspaceId: Id<"ws">,
  campaignId: string,
  options: { readonly except?: string } = {},
): Promise<Id<"mbx"> | null> {
  const workspace = db.forWorkspace(workspaceId);
  const pool = await workspace.select(campaignMailboxes, {
    where: eq(campaignMailboxes.campaignId, campaignId),
    orderBy: [asc(campaignMailboxes.createdAt), asc(campaignMailboxes.mailboxId)],
    limit: CAMPAIGN_MAILBOXES_MAX,
  });
  const usable: MailboxRow[] = [];
  for (const { mailboxId } of pool) {
    if (mailboxId === options.except) continue;
    const mailbox = await usableOrNull(db, workspaceId, mailboxId as Id<"mbx">);
    if (mailbox !== null) usable.push(mailbox);
  }
  const signedIn = usable.filter(isSignedIn);
  const candidates = (signedIn.length > 0 ? signedIn : usable).map((row) => row.id as Id<"mbx">);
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
