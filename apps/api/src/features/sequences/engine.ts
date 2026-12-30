/**
 * One check of an enrolment (F-032): what its Workflow does each time it
 * wakes. It reads the enrolment and answers whether the run is done or how
 * long to wait (woken early by a reply, bounce or unsubscribe, AC-F032-2).
 * In order:
 *
 * 1. an ended enrolment is done; an archived workspace stops it;
 * 2. a pause waits: for triage, a person, or the out-of-office return date;
 * 3. a reply stored in its thread, or its contact's or company's, holds the
 *    next step for triage; a company stopped by a reply stops it (AC-F032-3);
 * 4. the next step waits for its delay, then for the send window in the
 *    prospect's time zone, unless test mode lists the mailbox (AC-F032-1);
 *    a follow-up is held while the mailbox's inbox cannot be read (CR-191);
 * 5. the step is sent with `send()` (which checks the mailbox, domain and
 *    suppression and takes a slot from the coordinator); follow-ups reply in
 *    the first email's thread (AC-F032-4). A refusal stops the enrolment
 *    with its reason; pacing and retryable failures wait and try again.
 *
 * A campaign's sequence (T-053) also waits while its campaign is a draft or
 * paused (AC-F042-4), stops at a do-not-contact domain (AC-F042-3) or an
 * address that may no longer be enrolled (CR-074), and its first email
 * takes the campaign's A/B subject; every email ends with its footer.
 */
import {
  RETRY_DELAYS_SECONDS,
  SEQUENCE_BLOCKED_RETRY_HOURS,
  SEQUENCE_CHECKS_MAX,
  SEQUENCE_WAIT_MAX_DAYS,
} from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_SECOND } from "@ce/core/time";
import type { EventRuntime } from "../../events/runtime.ts";
import { isWorkspaceActive } from "../../platform/provisioning/index.ts";
import type { OutboundMessage, SendOutcome } from "../send/index.ts";
import { findMessage } from "../send/index.ts";
import { workerAddressGate, type AddressGate } from "./address-gate.ts";
import { inboxReadLately, type InboxGate } from "./inbox-gate.ts";
import {
  campaignHolds,
  campaignOfEnrollment,
  onDoNotContact,
  type CampaignRow,
} from "./campaign.ts";
import { campaignEnded, noLaterThanEnd } from "./campaign-end.ts";
import type { StopReason } from "./events.ts";
import { BLOCK_STOPS, holdsRun } from "./blocks.ts";
import { moveToPool } from "./rehome.ts";
import { mailboxRemoved, messageOf } from "./outbound.ts";
import { newReplyFor } from "./replies.ts";
import { stepPolicy, type StepPolicy } from "./settings.ts";
import {
  companyStopped,
  findEnrollment,
  stepsOf,
  workspaceOf,
  type EnrollmentRow,
  type StepRow,
} from "./store.ts";
import {
  completeEnrollment,
  pauseEnrollment,
  resumeEnrollment,
  stopEnrollment,
  type ChangeContext,
} from "./transitions.ts";
import { countAttempt, extendHold, recordSent } from "./sent.ts";
import { dueAt, turnOf } from "./turn.ts";
import { nextWindowOpening } from "./window.ts";

const WAIT_MAX_MS = SEQUENCE_WAIT_MAX_DAYS * MS_PER_DAY;

export interface EngineContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  /** The send interface (F-024), with the Workflow's unsubscribe origin. */
  readonly send: (message: OutboundMessage) => Promise<SendOutcome>;
  /** The Workflow's correlation id (AC-F006-1); the system acts. */
  readonly correlationId: string;
  /** Re-checks a found contact's address before each step; the Worker's by default. */
  readonly addressGate?: AddressGate;
  /** Asked before each follow-up; the inbound sync's last read by default (CR-191). */
  readonly inboxGate?: InboxGate;
}

export type CheckResult =
  | { readonly done: true; readonly status: string }
  | { readonly done: false; readonly waitMs: number };

function waitUntil(now: number, at: number): CheckResult {
  return { done: false, waitMs: Math.min(Math.max(at - now, 0), WAIT_MAX_MS) };
}

const waitLong: CheckResult = { done: false, waitMs: WAIT_MAX_MS };

function ended(row: EnrollmentRow | null): CheckResult {
  return { done: true, status: row?.status ?? "missing" };
}

async function retryLater(change: ChangeContext, row: EnrollmentRow, now: number) {
  const attempts = await countAttempt(change, row);
  const delay = RETRY_DELAYS_SECONDS[attempts - 1];
  // The mail server is still away: the step is held and tried again, not given up (CR-220).
  if (delay === undefined) return await held(change, row, now);
  return waitUntil(now, now + delay * MS_PER_SECOND);
}

async function sendStep(
  context: EngineContext,
  change: ChangeContext,
  row: EnrollmentRow,
  steps: readonly StepRow[],
  step: StepRow,
  campaign: CampaignRow | null,
  policy: StepPolicy,
): Promise<CheckResult> {
  const { runtime } = context;
  const outcome = await context.send(
    await messageOf(
      context,
      row,
      step,
      campaign,
      policy.footer,
      turnOf(row, step, policy.testMailbox ? null : policy.window),
    ),
  );
  const now = runtime.now();
  switch (outcome.outcome) {
    case "sent":
    case "already_sent": {
      // A held enrolment resumes once its step went out (CR-139).
      const current =
        row.status === "paused" ? ((await resumeEnrollment(change, row)) ?? row) : row;
      const first = current.stepsSent === 0;
      const stored = first
        ? await findMessage(runtime.db, workspaceOf(current), outcome.messageId)
        : null;
      const next = await recordSent(change, current, {
        messageId: outcome.messageId,
        rfcMessageId: outcome.rfcMessageId,
        sentAt: outcome.sentAt,
        providerThreadId: outcome.providerThreadId,
        subject: stored?.subject ?? null,
        last: step.position >= steps.length,
      });
      return next.status === "active" || next.status === "paused"
        ? { done: false, waitMs: 0 }
        : ended(next);
    }
    case "deferred":
      return waitUntil(now, outcome.retryAt);
    case "blocked":
      if (holdsRun(outcome)) return await held(change, row, now);
      return await stopped(change, row, BLOCK_STOPS[outcome.reason]);
    case "failed":
      if (!outcome.retryable) {
        await stopEnrollment(change, row, "send_failed", outcome.messageId);
        return ended({ ...row, status: "stopped" });
      }
      return await retryLater(change, row, now);
    case "in_progress":
      // It may have left: the step waits, held by no count of tries, until its
      // copy is found or a person settles it (`settledWaker`, CR-220).
      return waitUntil(now, now + SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR);
  }
}

/**
 * Holds the run (`sending_blocked`) until SEQUENCE_BLOCKED_RETRY_HOURS, or
 * until woken. A mailbox removed while the enrolment was paused for a reply
 * or out of office never comes back: it moves to another mailbox of its
 * campaign's pool (CR-220), or waits for one (`mailbox_removed`) instead of
 * trying again every few hours (CR-139).
 */
async function held(change: ChangeContext, row: EnrollmentRow, now: number) {
  if (await mailboxRemoved(change.runtime.db, row)) {
    if ((await moveToPool(change, row)) !== null) return { done: false, waitMs: 0 } as const;
    await pauseEnrollment(change, row, "mailbox_removed");
    return waitLong;
  }
  const resumeAt = now + SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR;
  if (row.status === "paused" && row.pauseReason === "sending_blocked")
    await extendHold(change, row, resumeAt);
  else await pauseEnrollment(change, row, "sending_blocked", { resumeAt });
  return waitUntil(now, resumeAt);
}

async function stopped(change: ChangeContext, row: EnrollmentRow, reason: StopReason) {
  await stopEnrollment(change, row, reason);
  return ended({ ...row, status: "stopped" });
}

/** A paused enrolment: answers the row to go on with, or how to wait. */
async function afterPause(
  change: ChangeContext,
  row: EnrollmentRow,
  now: number,
): Promise<EnrollmentRow | CheckResult> {
  if (row.status !== "paused") return row;
  const due = row.resumeAt !== null && row.resumeAt <= now;
  // A held enrolment tries again still held: it resumes only once a step goes out (CR-139).
  if (due && row.pauseReason === "sending_blocked") return row;
  if (due && row.pauseReason === "out_of_office")
    return (await resumeEnrollment(change, row)) ?? row;
  // A reply holds until it is triaged, whatever date its hold keeps for afterwards (CR-220).
  if (row.pauseReason === "reply" || row.resumeAt === null) return waitLong;
  return waitUntil(now, row.resumeAt);
}

/** One check; `check` counts the Workflow's checks from 1. */
export async function checkEnrollment(
  context: EngineContext,
  params: { workspaceId: Id<"ws">; enrollmentId: Id<"enr"> },
  check: number,
): Promise<CheckResult> {
  const { runtime, logger } = context;
  const change: ChangeContext = {
    runtime,
    logger,
    cause: { correlationId: context.correlationId, causationId: null, actor: null },
  };
  const found = await findEnrollment(runtime.db, params.workspaceId, params.enrollmentId);
  if (found === null || (found.status !== "active" && found.status !== "paused"))
    return ended(found);
  if (!(await isWorkspaceActive(runtime.db, params.workspaceId))) {
    return await stopped(change, found, "workspace_archived");
  }
  if (check > SEQUENCE_CHECKS_MAX) {
    return await stopped(change, found, "expired");
  }
  const now = runtime.now();
  const row = await afterPause(change, found, now);
  if (!("id" in row)) return row;

  const steps = await stepsOf(runtime.db, params.workspaceId, row.sequenceId, row.sequenceVersion);
  const step = steps[row.stepsSent];
  if (step === undefined) {
    // Nothing left to send (a version with no further steps): it is complete.
    await completeEnrollment(change, row);
    return ended({ ...row, status: "completed" });
  }

  if ((await newReplyFor(runtime.db, row)) !== null) {
    await pauseEnrollment(change, row, "reply");
    return waitLong;
  }
  if (
    row.companyDomain !== null &&
    (await companyStopped(runtime.db, params.workspaceId, row.companyDomain, row.createdAt))
  ) {
    return await stopped(change, row, "company_replied");
  }
  const campaign = await campaignOfEnrollment(runtime.db, params.workspaceId, row);
  // Archived: it stops now, even before the archive's stopper reaches it (CR-139).
  if (campaign?.status === "archived") return await stopped(change, row, "stopped_by_person");
  if (campaignHolds(campaign)) return waitLong;
  if (campaignEnded(campaign, now, row.timeZone))
    return await stopped(change, row, "campaign_ended");
  if (await onDoNotContact(runtime.db, params.workspaceId, row))
    return await stopped(change, row, "do_not_contact");

  const due = dueAt(row, step);
  if (due > now) return waitUntil(now, noLaterThanEnd(campaign, due));
  const policy = await stepPolicy(runtime, logger, params.workspaceId, row.mailboxId as Id<"mbx">);
  if (policy.paused) return await held(change, row, now);
  if (!policy.testMailbox) {
    const opens = nextWindowOpening(now, row.timeZone, policy.window);
    if (opens !== null && opens > now) return waitUntil(now, noLaterThanEnd(campaign, opens));
  }
  // They may have answered in an inbox nobody could read (CR-191).
  const inboxGate = context.inboxGate ?? inboxReadLately;
  if (row.stepsSent > 0 && !(await inboxGate(runtime.db, params.workspaceId, row.mailboxId, now))) {
    logger.warn("follow-up held: the mailbox's inbox is not being read", {
      enrollmentId: row.id,
      mailboxId: row.mailboxId,
    });
    return await held(change, row, now);
  }
  if (row.contactId !== null) {
    const gate = context.addressGate ?? (await workerAddressGate(runtime, logger));
    if (!(await gate(params.workspaceId, row.address)).allowed)
      return await stopped(change, row, "address_not_enrollable");
  }
  // The checks above take time (DNS, the address re-check): a reply stored meanwhile holds the step too (CR-139).
  if ((await newReplyFor(runtime.db, row)) !== null) {
    await pauseEnrollment(change, row, "reply");
    return waitLong;
  }
  // The footer is checked at enrolment, but it can be cleared since: no cold email goes without one (CR-139).
  if ((campaign?.footer ?? policy.footer) === null) {
    logger.warn("sequence step held: no compliance footer", { enrollmentId: row.id });
    return await held(change, row, now);
  }
  return await sendStep(context, change, row, steps, step, campaign, policy);
}
