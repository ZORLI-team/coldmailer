/**
 * Campaigns and company ownership (F-042): a campaign ties an offer, a
 * persona version, a sequence, a mailbox pool, A/B subject lines and the
 * compliance footer; it launches once its launch checks pass (AC-F042-1),
 * and pausing it holds every enrolment where it is (AC-F042-4). The first
 * campaign to enrol someone at a company holds it, and no other campaign
 * enrols there (AC-F042-2); do-not-contact domains are imported from a CSV
 * or a CRM's exported list (AC-F042-3). Wired in from the registries: the routes
 * (`/v1/campaigns`), the enrolment guard, the do-not-contact list imports
 * ask, the outreach filter's claimed companies, the resource usage check,
 * the drafting offer source and the wake handlers. For the features that
 * follow:
 *
 * - the review queue approves into the campaign of the angle's persona
 *   with `campaignForPersona` and `enrolInCampaign`;
 * - results (T-054) read `campaign.*` and `company.claimed`, and an
 *   enrolment's A/B subject line with `subjectVariantOf`;
 * - archiving (T-080) stops a campaign's enrolments and releases its
 *   company claims; a contact cools down for COOLDOWN_AFTER_SEQUENCE_DAYS
 *   after a sequence before joining a campaign, the same one included (CR-167).
 */
export { archiveCampaign } from "./archive/index.ts";
export { angleSlots, launchChecks, LAUNCH_PROBLEMS, type LaunchCheck } from "./checks.ts";
export { createCampaign, updateCampaign, type CampaignContext } from "./definitions.ts";
export { claimedCompanyDirectory, prospectDirectory } from "./directory.ts";
export { dncList, domainOf, importDoNotContact } from "./dnc.ts";
export { campaignForPersona, enrolInCampaign } from "./enrol.ts";
export { CAMPAIGN_ERRORS } from "./errors.ts";
export { campaignGuard } from "./guard.ts";
export { assertNotCoolingDown, cooldownOf } from "./cooldown/index.ts";
export { CAMPAIGN_HANDLERS, enrollmentsStopper, enrollmentWaker } from "./handlers.ts";
export { campaignRoutes } from "./http/index.ts";
export { changeCampaignState } from "./lifecycle.ts";
export { canSend } from "./pool.ts";
export { campaignOfferSource } from "./offer-source.ts";
export type { CampaignRow } from "./store.ts";
export { campaignUsage } from "./usage.ts";
export { subjectVariantOf } from "../sequences/campaign.ts";
