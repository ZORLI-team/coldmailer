/**
 * The problem words of Review: first emails, calibration, research and
 * groups of emails (CR-185), kept apart so problems.ts stays under
 * FILE_MAX_LINES. PROBLEMS spreads them in.
 */
import type { ProblemWords } from "./problems.ts";

export const REVIEW_PROBLEMS = {
  review: {
    title: "review.problemTitle",
    codes: {
      "auth.forbidden": "review.forbidden",
      "review.not_enrollable": "review.problem.notEnrollable",
      // By the error's `details.reason` (CR-240).
      "review.not_enrollable:not_checked": "review.problem.address.notChecked",
      "review.not_enrollable:invalid": "review.problem.address.invalid",
      "review.not_enrollable:unchecked": "review.problem.address.unchecked",
      "review.not_enrollable:risky": "review.problem.address.risky",
      "review.not_enrollable:free_mail": "review.problem.address.freeMail",
      "review.angle_offer_differs": "review.problem.offerDiffers",
      "review.time_zone_needed": "review.problem.timeZone",
      "review.sequence_slots_missing": "review.problem.slots",
      "review.angle_flagged": "review.problem.flagged",
      "review.already_reviewed": "review.problem.decided",
      "review.email_changed": "review.problem.emailChanged",
      "review.being_rewritten": "review.problem.beingRewritten",
      "email_group.sample_unread": "review.problem.sampleUnread",
      "email_group.wrong_state": "review.problem.groupChanged",
      "email_group.too_few": "review.problem.groupChanged",
      "email_group.no_agents": "review.problem.noAgents",
      "review.already_emailing": "review.problem.alreadyEmailing",
      "review.already_sent": "review.problem.alreadySent",
      "template.lint_failed": "review.problem.lint",
      "sequence.already_enrolled": "review.problem.enrolled",
      "calibration.no_companies": "review.problem.noCompanies",
      "proposal.no_longer_applies": "review.problem.stale",
      "campaign.contact_cooling_down": "review.problem.coolingDown",
      "campaign.archived": "review.problem.archived",
      "campaign.ended": "review.problem.ended",
      "campaign.do_not_contact": "review.problem.doNotContact",
      "campaign.company_claimed": "review.problem.claimed",
      "booking.meeting_upcoming": "booking.problem.meetingUpcoming",
      "campaign.none_for_persona": "review.problem.noCampaign",
      "research_batch.running": "review.problem.researchRunning",
      "research_batch.nothing_to_research": "review.problem.nothingToResearch",
      "new_people.nothing_to_write": "review.problem.noNewPeople",
      "research_batch.not_running": "review.problem.researchNotRunning",
      "research.already_running": "review.problem.companyResearching",
    },
  },
} as const satisfies Readonly<Record<string, ProblemWords>>;
