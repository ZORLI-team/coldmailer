/**
 * Campaign events (F-042, built by T-053), spread into `MAIL_EVENT_CATALOG`
 * by `catalog.ts`, which is at its line limit. Topic: `send`. Payloads carry
 * ids and states, never an address, domain or text.
 *
 * - `campaign.created`, `campaign.launched`, `campaign.paused`,
 *   `campaign.resumed`: a campaign's life (AC-F042-1, AC-F042-4); launching
 *   and resuming let its enrolments go on, pausing holds every one where it
 *   is. Subject `campaign:<id>`.
 * - `campaign.archived` (T-080): a person ended the campaign; its running
 *   and held enrolments stop, and its company claims were released in the
 *   same batch, so another campaign may enrol at those companies. Subject
 *   `campaign:<id>`.
 * - `campaign.batch_queued` (CR-123, PERF-9): a launch, resume or archive
 *   handled its first CAMPAIGN_FANOUT_BATCH_SIZE enrolments; the next batch
 *   (`wake` or `stop`) starts after enrolment `after`. Subject `campaign:<id>`.
 * - `item.archived`, `item.restored` (CR-123, FLOW-9): a person archived an
 *   offer, persona, sequence or company no running campaign used (hidden
 *   from lists, kept whole), or brought it back. Subject `<kind>:<id>`.
 * - `company.claimed`: the first campaign to enrol someone at a company now
 *   holds it (AC-F042-2). Subject `campaign:<id>`.
 * - `enrollment.moved`: a removed mailbox's enrolment goes on from another
 *   mailbox of its campaign's pool (AC-F018-4). Subject `enrollment:<id>`.
 * - `enrollment.stopped` version 2: version 1's reasons plus the ones
 *   campaigns add (the address may no longer be enrolled, CR-074; its
 *   domain is on the do-not-contact list, AC-F042-3). Version 1 is still
 *   emitted for its own reasons, so its readers are unchanged.
 * - `enrollment.stopped` version 3 (CR-158): version 2's reasons plus
 *   `meeting_booked`, emitted only for that reason.
 * - `enrollment.stopped` version 4 (CR-169): version 3's reasons plus
 *   `not_delivered`, emitted only for that reason.
 * - `enrollment.stopped` version 5 (CR-260): version 4's reasons plus
 *   `campaign_ended`, emitted only for that reason.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";
import { ENROLLMENT_STOP_REASONS } from "./sequence-catalog.ts";

/** The stop reasons only `enrollment.stopped` version 2 carries. */
export const ENROLLMENT_STOP_REASONS_V2_ONLY = Object.freeze([
  /** `enrollableAddress` turned the address down at the last re-check before a step. */
  "address_not_enrollable",
  /** The company's domain was put on the do-not-contact list. */
  "do_not_contact",
] as const);

export const ENROLLMENT_STOP_REASONS_V2 = Object.freeze([
  ...ENROLLMENT_STOP_REASONS,
  ...ENROLLMENT_STOP_REASONS_V2_ONLY,
] as const);

/** Version 3 (CR-158): someone at the company booked a meeting. */
export const ENROLLMENT_STOP_REASONS_V3 = Object.freeze([
  ...ENROLLMENT_STOP_REASONS_V2,
  "meeting_booked",
] as const);

/** Version 4 (CR-169): their server refused an email, or two of them soft bounced. */
export const ENROLLMENT_STOP_REASONS_V4 = Object.freeze([
  ...ENROLLMENT_STOP_REASONS_V3,
  "not_delivered",
] as const);

/** Version 5 (CR-260): the campaign's last day has passed. */
export const ENROLLMENT_STOP_REASONS_V5 = Object.freeze([
  ...ENROLLMENT_STOP_REASONS_V4,
  "campaign_ended",
] as const);

const stopped = {
  enrollmentId: idSchema("enr"),
  sequenceId: idSchema("seq"),
  mailboxId: idSchema("mbx"),
  stepsSent: z.number().int().nonnegative(),
  messageId: idSchema("msg").nullable(),
};

const campaign = { campaignId: idSchema("cmp"), sequenceId: idSchema("seq") };

/** The kinds of item a person may archive (CR-123, FLOW-9). */
const ARCHIVABLE_KINDS = Object.freeze(["offer", "persona", "sequence", "company"] as const);
const item = { kind: z.enum(ARCHIVABLE_KINDS), itemId: z.string().min(1) };

export const CAMPAIGN_EVENTS = Object.freeze({
  /** A campaign was created as a draft. */
  campaignCreated: defineEvent(
    "campaign.created",
    1,
    z.strictObject({
      ...campaign,
      personaId: idSchema("prs"),
      personaVersion: z.number().int().positive(),
      offerId: idSchema("ofr").nullable(),
    }),
    { topic: "send" },
  ),
  /** Its launch checks passed and it launched: its enrolments go on. */
  campaignLaunched: defineEvent("campaign.launched", 1, z.strictObject(campaign), {
    topic: "send",
  }),
  /** It was paused: every enrolment waits where it is. */
  campaignPaused: defineEvent("campaign.paused", 1, z.strictObject(campaign), {
    topic: "send",
  }),
  /** It was resumed: every enrolment goes on from where it waited. */
  campaignResumed: defineEvent("campaign.resumed", 1, z.strictObject(campaign), {
    topic: "send",
  }),
  /** It was archived: its enrolments stop and its company claims were released. */
  campaignArchived: defineEvent("campaign.archived", 1, z.strictObject(campaign), {
    topic: "send",
  }),
  /** The next batch of a campaign's enrolments to wake or stop, after enrolment `after`. */
  campaignBatchQueued: defineEvent(
    "campaign.batch_queued",
    1,
    z.strictObject({ ...campaign, action: z.enum(["wake", "stop"]), after: idSchema("enr") }),
    { topic: "send" },
  ),
  /** An offer, persona, sequence or company was archived. */
  itemArchived: defineEvent("item.archived", 1, z.strictObject(item), { topic: "send" }),
  /** An archived offer, persona, sequence or company was brought back. */
  itemRestored: defineEvent("item.restored", 1, z.strictObject(item), { topic: "send" }),
  /** The campaign now holds the company of the enrolment. */
  companyClaimed: defineEvent(
    "company.claimed",
    1,
    z.strictObject({
      campaignId: idSchema("cmp"),
      companyId: idSchema("co").nullable(),
      enrollmentId: idSchema("enr"),
    }),
    { topic: "send" },
  ),
  /** The enrolment sends from another mailbox of its campaign's pool. */
  enrollmentMoved: defineEvent(
    "enrollment.moved",
    1,
    z.strictObject({
      enrollmentId: idSchema("enr"),
      sequenceId: idSchema("seq"),
      campaignId: idSchema("cmp"),
      fromMailboxId: idSchema("mbx"),
      mailboxId: idSchema("mbx"),
    }),
    { topic: "send" },
  ),
  /** As version 1, with the reasons campaigns add. */
  enrollmentStoppedV2: defineEvent(
    "enrollment.stopped",
    2,
    z.strictObject({ ...stopped, reason: z.enum(ENROLLMENT_STOP_REASONS_V2) }),
    { topic: "send" },
  ),
  /** As version 2, with `meeting_booked`. */
  enrollmentStoppedV3: defineEvent(
    "enrollment.stopped",
    3,
    z.strictObject({ ...stopped, reason: z.enum(ENROLLMENT_STOP_REASONS_V3) }),
    { topic: "send" },
  ),
  /** As version 3, with `not_delivered`. */
  enrollmentStoppedV4: defineEvent(
    "enrollment.stopped",
    4,
    z.strictObject({ ...stopped, reason: z.enum(ENROLLMENT_STOP_REASONS_V4) }),
    { topic: "send" },
  ),
  /** As version 4, with `campaign_ended`. */
  enrollmentStoppedV5: defineEvent(
    "enrollment.stopped",
    5,
    z.strictObject({ ...stopped, reason: z.enum(ENROLLMENT_STOP_REASONS_V5) }),
    { topic: "send" },
  ),
});
