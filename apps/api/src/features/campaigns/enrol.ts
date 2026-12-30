/**
 * Enrolling an approved contact into a campaign (F-042; CR-075, CR-076):
 * the campaign's sequence, from the pool mailbox with the fewest running
 * enrolments that can send (any of the pool's: its owner put a personal
 * mailbox there, CR-123, FLOW-6), through the sequence engine's `enrol`, whose guards refuse
 * do-not-contact domains and companies another campaign holds and claim
 * the company for this one. The review queue approves into the campaign
 * that targets the angle's persona (the one named, else the newest
 * running one, else the newest).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { campaignEnded } from "../sequences/campaign-end.ts";
import { enrol, type EnrolContext, type EnrolRequest } from "../sequences/index.ts";
import type { EnrollmentRow } from "../sequences/store.ts";
import { CAMPAIGN_ERRORS } from "./errors.ts";
import { pickMailbox } from "./pool.ts";
import { campaignsOfPersona, findCampaign, type CampaignRow } from "./store.ts";

/**
 * The campaign an approved angle of `personaId` is enrolled in. One whose
 * last day has passed is picked only when there is no other (CR-260).
 */
export async function campaignForPersona(
  db: Database,
  workspaceId: Id<"ws">,
  personaId: string,
  now: number,
  campaignId?: string,
): Promise<CampaignRow> {
  if (campaignId !== undefined) {
    const named = await findCampaign(db, workspaceId, campaignId);
    if (named === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
    if (named.personaId !== personaId) throw new AppError(CAMPAIGN_ERRORS.noCampaign);
    if (named.status === "archived") throw new AppError(CAMPAIGN_ERRORS.archived);
    return named;
  }
  // An archived campaign enrols no one, so it is never picked (T-080).
  const all = (await campaignsOfPersona(db, workspaceId, personaId)).filter(
    (each) => each.status !== "archived",
  );
  const open = all.filter((each) => !campaignEnded(each, now));
  const targeting = open.length > 0 ? open : all;
  const chosen = targeting.find((each) => each.status === "active") ?? targeting[0];
  if (chosen === undefined) throw new AppError(CAMPAIGN_ERRORS.noCampaign);
  return chosen;
}

export async function enrolInCampaign(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  campaign: CampaignRow,
  request: Omit<EnrolRequest, "sequenceId" | "mailboxId">,
): Promise<EnrollmentRow> {
  const { db } = enrolling.runtime;
  // Each pool mailbox was added by its owner or is shared, so the campaign
  // authorises sending from it, whoever approves (CR-123, FLOW-6).
  const mailboxId = await pickMailbox(db, workspaceId, campaign);
  if (mailboxId === null) throw new AppError(CAMPAIGN_ERRORS.noMailbox);
  return await enrol(enrolling, workspaceId, {
    ...request,
    sequenceId: campaign.sequenceId,
    mailboxId,
    poolOf: campaign.id,
  });
}
