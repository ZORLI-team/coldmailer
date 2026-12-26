/**
 * What a campaign's definition must hold before it is stored: a sequence no
 * other campaign runs, mailboxes the member may use, a persona and an offer
 * that are not archived, and, once launched, what its launch checked.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, campaigns, enrollments, eq, gte, inArray, ne } from "@ce/db";
import { findResource } from "../../platform/ownership/index.ts";
import { findMailbox } from "../mailboxes/store.ts";
import { offerDefinition } from "../offers/index.ts";
import { personaDefinition } from "../personas/index.ts";
import { completeFooter, workspaceFooter } from "../sequences/settings.ts";
import { findSequence, LIVE_STATUSES } from "../sequences/store.ts";
import type { CampaignChanges, CampaignContext, CampaignInput } from "./definitions.ts";
import { CAMPAIGN_ERRORS } from "./errors.ts";
import type { CampaignRow } from "./store.ts";

/** Refuses a sequence that is missing, archived or run by another campaign. */
export async function assertSequenceFree(
  context: CampaignContext,
  sequenceId: string,
  campaignId: string | null,
) {
  const { db } = context.runtime;
  const { workspaceId } = context.member;
  const sequence = await findSequence(db, workspaceId, sequenceId);
  if (sequence === null)
    throw new AppError(CAMPAIGN_ERRORS.referenceNotFound, { details: { sequenceId } });
  if (sequence.archivedAt !== null)
    throw new AppError(CAMPAIGN_ERRORS.referenceArchived, { details: { sequenceId } });
  const [taken] = await db.forWorkspace(workspaceId).select(campaigns, {
    // An archived campaign gives its sequence up (CR-123, FLOW-8).
    where: and(eq(campaigns.sequenceId, sequenceId), ne(campaigns.status, "archived")),
    limit: 1,
  });
  if (taken !== undefined && taken.id !== campaignId)
    throw new AppError(CAMPAIGN_ERRORS.sequenceTaken, { details: { campaignId: taken.id } });
}

/**
 * People approved into a draft wait for its launch, which holds them by
 * their sequence: under another sequence the draft would hold them no more
 * and their emails would go at once (CR-220).
 */
export async function assertNobodyEnrolled(context: CampaignContext, campaign: CampaignRow) {
  const [enrolled] = await context.runtime.db
    .forWorkspace(context.member.workspaceId)
    .select(enrollments, {
      where: and(
        eq(enrollments.sequenceId, campaign.sequenceId),
        inArray(enrollments.status, LIVE_STATUSES),
        gte(enrollments.createdAt, campaign.createdAt),
      ),
      limit: 1,
    });
  if (enrolled !== undefined)
    throw new AppError(CAMPAIGN_ERRORS.sequenceHasPeople, {
      details: { sequenceId: campaign.sequenceId },
    });
}

/**
 * Every pool mailbox exists and is the member's own or shared. One already
 * in the pool (`kept`, such as a teammate's own mailbox its owner put there)
 * may stay, so that saving the pool again does not refuse it (CR-139).
 */
export async function assertPool(
  context: CampaignContext,
  mailboxIds: readonly string[],
  kept: ReadonlyMap<string, string> = new Map(),
) {
  const { db } = context.runtime;
  const { workspaceId, userId } = context.member;
  for (const mailboxId of new Set(mailboxIds)) {
    if (kept.has(mailboxId)) continue;
    const [mailbox, owner] = await Promise.all([
      findMailbox(db, workspaceId, mailboxId as Id<"mbx">),
      findResource(db, workspaceId, { resourceType: "mailbox", resourceId: mailboxId }),
    ]);
    if (mailbox === null || owner === null)
      throw new AppError(CAMPAIGN_ERRORS.referenceNotFound, { details: { mailboxId } });
    if (owner.scope === "personal" && owner.ownerId !== userId)
      throw new AppError(CAMPAIGN_ERRORS.mailboxNotAllowed, { details: { mailboxId } });
  }
}

/**
 * The persona version and the offer the campaign uses. A persona or offer
 * newly chosen may not be archived (CR-139); one the campaign already uses
 * stays, so a campaign whose persona was archived later can still be edited.
 */
export async function targetOf(
  context: CampaignContext,
  input: Pick<CampaignInput, "personaId" | "personaVersion" | "offerId">,
  current: Pick<CampaignRow, "personaId" | "offerId"> | null = null,
) {
  const { db } = context.runtime;
  const persona = await personaDefinition(
    db,
    context.member,
    input.personaId,
    input.personaVersion,
  );
  if (persona.persona.archivedAt !== null && persona.persona.id !== current?.personaId)
    throw new AppError(CAMPAIGN_ERRORS.referenceArchived, {
      details: { personaId: input.personaId },
    });
  const offerId = input.offerId === undefined ? persona.content.offerId : input.offerId;
  if (offerId !== null) {
    const offer = await offerDefinition(db, context.member.workspaceId, offerId);
    if (offer.offer.archivedAt !== null && offerId !== current?.offerId)
      throw new AppError(CAMPAIGN_ERRORS.referenceArchived, { details: { offerId } });
  }
  return { personaVersion: persona.content.version, offerId };
}

/**
 * A launched campaign (running or paused) keeps what its launch checked: its
 * pool is never emptied, and its own footer cleared only for the
 * workspace's (CR-139, CR-164).
 */
export async function assertStillLaunchable(
  { runtime, logger, member }: CampaignContext,
  current: CampaignRow,
  changes: CampaignChanges,
) {
  if (current.status === "draft") return;
  if (changes.mailboxIds !== undefined && changes.mailboxIds.length === 0)
    throw new AppError(CAMPAIGN_ERRORS.launchChecksFailed, { details: { problem: "pool_empty" } });
  if (changes.footer === undefined) return;
  const footer =
    changes.footer === null
      ? await workspaceFooter(runtime, logger, member.workspaceId)
      : completeFooter(changes.footer);
  if (footer === null)
    throw new AppError(CAMPAIGN_ERRORS.launchChecksFailed, {
      details: { problem: "footer_missing" },
    });
}
