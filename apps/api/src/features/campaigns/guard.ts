/**
 * The campaigns' enrolment guard (`enrollmentGuards`, defined from the
 * route registry): before anyone is enrolled,
 *
 * - a person the do-not-contact list covers is refused, in a campaign or
 *   not (AC-F042-3): by their address's domain, their company's domain or
 *   their company record's, a listed domain covering its subdomains (CR-139);
 * - an archived campaign enrols no one (T-080): it gives up its sequence,
 *   so enrolling there by hand is an enrolment outside any campaign
 *   (CR-123, FLOW-8), and approving into it is refused where it is named;
 * - a campaign whose last day has passed enrols no one (CR-260);
 * - a contact whose enrolment finished less than
 *   COOLDOWN_AFTER_SEQUENCE_DAYS ago, in this campaign (CR-167) or another
 *   sequence, cannot join the campaign; the refusal names the day they may (T-080, `cooldown/`);
 * - in a campaign's sequence, a company another campaign holds is refused
 *   (AC-F042-2); the first enrolment at a company claims it for its
 *   campaign, in the enrolment's own batch, with `company.claimed`. The
 *   unique claim per domain keeps two campaigns from claiming it at once.
 */
import { AppError } from "@ce/core/errors";
import { companyClaims } from "@ce/db";
import type { EnrollmentGuard } from "../sequences/guards.ts";
import { campaignEnded } from "../sequences/campaign-end.ts";
import { campaignOfSequence } from "../sequences/campaign.ts";
import { assertNotCoolingDown } from "./cooldown/index.ts";
import { CAMPAIGN_ERRORS } from "./errors.ts";
import { companyClaimed } from "./events.ts";
import { personOnDoNotContact } from "../sequences/dnc-match.ts";
import { claimOf } from "./store.ts";

const NOTHING = Object.freeze({ queries: [], events: [] });

export const campaignGuard: EnrollmentGuard = async (runtime, enrolment) => {
  const { workspaceId, companyDomain } = enrolment;
  const workspace = runtime.db.forWorkspace(workspaceId);
  if (await personOnDoNotContact(workspace, enrolment))
    throw new AppError(CAMPAIGN_ERRORS.doNotContact);

  const campaign = await campaignOfSequence(runtime.db, workspaceId, enrolment.sequenceId);
  if (campaign === null) return NOTHING;
  if (campaignEnded(campaign, runtime.now(), enrolment.timeZone))
    throw new AppError(CAMPAIGN_ERRORS.ended, { details: { campaignId: campaign.id } });
  await assertNotCoolingDown(workspace, enrolment.address, runtime.now());
  if (companyDomain === null) return NOTHING;
  const claim = await claimOf(workspace, companyDomain);
  if (claim !== null) {
    if (claim.campaignId === campaign.id) return NOTHING;
    throw new AppError(CAMPAIGN_ERRORS.companyClaimed, {
      details: { campaignId: claim.campaignId },
    });
  }
  return {
    queries: [
      workspace.insert(companyClaims, {
        companyDomain,
        companyId: enrolment.companyId,
        campaignId: campaign.id,
        enrollmentId: enrolment.enrollmentId,
        claimedBy: enrolment.userId,
      }),
    ],
    events: [
      companyClaimed(
        runtime,
        workspaceId,
        {
          campaignId: campaign.id,
          companyId: enrolment.companyId,
          enrollmentId: enrolment.enrollmentId,
        },
        { actor: enrolment.userId, correlationId: enrolment.correlationId },
      ),
    ],
  };
};
