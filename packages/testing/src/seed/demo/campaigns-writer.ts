/**
 * The demo's campaign (T-053): "Agency finance leads", the InvoiceBot
 * outreach of design/screens/Sequence.dc.html, selling the demo offer to
 * the demo persona at its current version. It runs its own sequence, whose
 * first email is written by the angle writer (subject, opener, bridge,
 * ask), so approving a researched contact in Review enrols them here; the
 * older demo sequence keeps its manual enrolments. Two subject lines are
 * tested against each other; the pool is the founder's mailbox and the
 * shared `hello@` (`alex@` waits for its owner to reconnect it). It was
 * launched two days before the seed. No company is claimed yet: the first
 * approval claims one. A do-not-contact list of two domains. Rewritten on
 * every seed.
 */
import { createIdFactory, type Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  campaignMailboxes,
  campaigns,
  companyClaims,
  dncDomains,
  eq,
  inArray,
  sequences,
  sequenceSteps,
  type ScopedQuery,
} from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import { TEAM_MAILBOXES, teamMailboxId } from "./team-mailboxes-writer.ts";
import { demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

const SEQUENCE_NAME = "Agency finance leads, researched";

/** The campaign's id and its sequence's: the same on every run. */
export function demoCampaignId(): Id<"cmp"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(40) })("cmp");
}
export function demoCampaignSequenceId(): Id<"seq"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(41) })("seq");
}

/** The campaign's sequence (`wait`: days after the step before): the angle writer's first email, then two short follow-ups. */
export const DEMO_CAMPAIGN_STEPS = [
  {
    wait: 0,
    subject: "{{ai:subject}}",
    body: "Hi {{first_name}},\n\n{{ai:opener}}\n\n{{ai:bridge}}\n\n{{ai:ask}}",
  },
  {
    wait: 3,
    subject: null,
    body: "Hi {{first_name}}, one more thing: reminders stop the moment a client pays, so nobody at {{company}} chases an invoice that is already settled.\n\nHow are late payers followed up today?",
  },
  {
    wait: 4,
    subject: null,
    body: "Hi {{first_name}}, this is my last email about reminders. If the timing is wrong, no reply is needed.",
  },
] as const;

/** The A/B subject lines of the first email. */
export const DEMO_SUBJECTS = ["{{ai:subject}}", "Payment reminders at {{company}}"];
/** The do-not-contact list: domains a CSV brought in. */
export const DEMO_DNC_DOMAINS = ["vantagehq.example", "northpeakpartners.example"];

/** The pool: the founder's mailbox and the shared team mailboxes that can send. */
function pool(): Id<"mbx">[] {
  return [
    demoMailboxId(),
    ...TEAM_MAILBOXES.filter((mailbox) => mailbox.state === "active").map((mailbox) =>
      teamMailboxId(mailbox.idByte),
    ),
  ];
}

export const campaignsWriter: DemoWriter = {
  name: "campaigns",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data, target, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const id = demoCampaignId();
    const sequenceId = demoCampaignSequenceId();
    const mailboxes = pool();
    const launchedAt = now - 2 * MS_PER_DAY;
    const queries: ScopedQuery<unknown>[] = [
      workspace.delete(companyClaims, eq(companyClaims.campaignId, id)),
      workspace.delete(campaignMailboxes, eq(campaignMailboxes.campaignId, id)),
      workspace.delete(campaigns, eq(campaigns.id, id)),
      workspace.delete(sequenceSteps, eq(sequenceSteps.sequenceId, sequenceId)),
      workspace.delete(sequences, eq(sequences.id, sequenceId)),
      workspace.delete(dncDomains, inArray(dncDomains.domain, DEMO_DNC_DOMAINS)),
      workspace.insert(sequences, {
        id: sequenceId,
        name: SEQUENCE_NAME,
        version: 1,
        createdBy: target.ownerId,
        updatedBy: target.ownerId,
      }),
      workspace.insert(
        sequenceSteps,
        DEMO_CAMPAIGN_STEPS.map((step, index) => ({
          sequenceId,
          version: 1,
          position: index + 1,
          delayDays: step.wait,
          subject: step.subject,
          body: step.body,
        })),
      ),
      workspace.insert(campaigns, {
        id,
        name: "Agency finance leads",
        offerId: data.offer.id,
        personaId: data.persona.id,
        personaVersion: data.persona.version,
        sequenceId,
        subjects: DEMO_SUBJECTS,
        footer: {
          postalAddress: "[Your postal address]",
          optOutLine: "If this isn't relevant, reply 'stop' and I won't write again.",
        },
        status: "active",
        createdBy: target.ownerId,
        updatedBy: target.ownerId,
        launchedAt,
        launchedBy: target.ownerId,
        pausedAt: null,
      }),
      workspace.insert(
        campaignMailboxes,
        mailboxes.map((mailboxId) => ({ campaignId: id, mailboxId, addedBy: target.ownerId })),
      ),
      workspace.insert(
        dncDomains,
        DEMO_DNC_DOMAINS.map((domain) => ({
          domain,
          source: "csv" as const,
          addedBy: target.ownerId,
        })),
      ),
    ];
    for (const query of queries) context.uow.add(query);
    // The sequence, its steps, the campaign, its pool and the do-not-contact domains.
    return 1 + DEMO_CAMPAIGN_STEPS.length + 1 + mailboxes.length + DEMO_DNC_DOMAINS.length;
  },
};
