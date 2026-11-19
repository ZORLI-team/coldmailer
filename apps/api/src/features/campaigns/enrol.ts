/**
 * Enrolling an approved contact into a campaign (F-042; CR-075, CR-076):
 * the campaign's sequence, from the pool mailbox with the fewest running
 * enrolments that can send and that the member may use (their own or a
 * shared one), through the sequence engine's `enrol`, whose guards refuse
 * do-not-contact domains and companies another campaign holds and claim
 * the company for this one. The review queue approves into the campaign
 * that targets the angle's persona (the one named, else the newest
 * running one, else the newest).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { findResource } from "../../platform/ownership/index.ts";
import { enrol, type EnrolContext, type EnrolRequest } from "../sequences/index.ts";
import { poolMailbox } from "../sequences/campaign.ts";
import type { EnrollmentRow } from "../sequences/store.ts";
import { CAMPAIGN_ERRORS } from "./errors.ts";
import { canSend } from "./pool.ts";
import { campaignsOfPersona, findCampaign, type CampaignRow } from "./store.ts";

/** The campaign an approved angle of `personaId` is enrolled in. */
export async function campaignForPersona(
  db: Database,
  workspaceId: Id<"ws">,
  personaId: string,
  campaignId?: string,
): Promise<CampaignRow> {
  if (campaignId !== undefined) {
    const named = await findCampaign(db, workspaceId, campaignId);
    if (named === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
    if (named.personaId !== personaId) throw new AppError(CAMPAIGN_ERRORS.noCampaign);
    return named;
  }
  // An archived campaign enrols no one, so it is never picked (T-080).
  const targeting = (await campaignsOfPersona(db, workspaceId, personaId)).filter(
    (each) => each.status !== "archived",
  );
  const chosen = targeting.find((each) => each.status === "active") ?? targeting[0];
  if (chosen === undefined) throw new AppError(CAMPAIGN_ERRORS.noCampaign);
  return chosen;
}

async function mayUse(db: Database, workspaceId: Id<"ws">, userId: string, mailboxId: Id<"mbx">) {
  const owner = await findResource(db, workspaceId, {
    resourceType: "mailbox",
    resourceId: mailboxId,
  });
  if (owner === null || (owner.scope === "personal" && owner.ownerId !== userId)) return false;
  return await canSend(db, workspaceId, mailboxId);
}

export async function enrolInCampaign(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  campaign: CampaignRow,
  request: Omit<EnrolRequest, "sequenceId" | "mailboxId">,
): Promise<EnrollmentRow> {
  const { db } = enrolling.runtime;
  const mailboxId = await poolMailbox(db, workspaceId, campaign.id, {
    usable: (id) => mayUse(db, workspaceId, enrolling.userId, id),
  });
  if (mailboxId === null) throw new AppError(CAMPAIGN_ERRORS.noMailbox);
  return await enrol(enrolling, workspaceId, {
    ...request,
    sequenceId: campaign.sequenceId,
    mailboxId,
  });
}
