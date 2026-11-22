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
  SEQUENCE_STEP_DELAY_MAX_DAYS,
  SEQUENCE_WAIT_MAX_DAYS,
} from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { eq, threads, type CampaignFooter } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { isWorkspaceActive } from "../../platform/provisioning/index.ts";
import type { OutboundMessage, SendOutcome } from "../send/index.ts";
import { findMessage } from "../send/index.ts";
import { workerAddressGate, type AddressGate } from "./address-gate.ts";
import {
  campaignHolds,
  campaignOfSequence,
  campaignSubject,
  onDoNotContact,
  withFooter,
  type CampaignRow,
} from "./campaign.ts";
import type { StopReason } from "./events.ts";
import { BLOCK_STOPS, RECOVERABLE_BLOCKS } from "./blocks.ts";
import { newReplyFor } from "./replies.ts";
import { stepPolicy } from "./settings.ts";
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
  countAttempt,
  pauseEnrollment,
  recordSent,
  resumeEnrollment,
  stopEnrollment,
  type ChangeContext,
} from "./transitions.ts";
import { MS_PER_DAY, MS_PER_HOUR } from "./timing.ts";
import { nextWindowOpening } from "./window.ts";

const MS_PER_SECOND = 1000;
const WAIT_MAX_MS = SEQUENCE_WAIT_MAX_DAYS * MS_PER_DAY;
/** The data slot a follow-up's subject is filled from: the first email's subject as sent. */
export const THREAD_SUBJECT_SLOT = "thread_subject";
const FOLLOW_UP_SUBJECT = `Re: {{${THREAD_SUBJECT_SLOT}}}`;

export interface EngineContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  /** The send interface (F-024), with the Workflow's unsubscribe origin. */
  readonly send: (message: OutboundMessage) => Promise<SendOutcome>;
  /** The Workflow's correlation id (AC-F006-1); the system acts. */
  readonly correlationId: string;
  /** Re-checks a found contact's address before each step; the Worker's by default. */
  readonly addressGate?: AddressGate;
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

/** When the next step is due: its delay after the step before (or after the enrolment). */
function dueAt(row: EnrollmentRow, step: StepRow): number {
  const delay = Math.min(step.delayDays, SEQUENCE_STEP_DELAY_MAX_DAYS) * MS_PER_DAY;
  return (row.lastSentAt ?? row.createdAt) + delay;
}

async function threadIdOf(runtime: EventRuntime, row: EnrollmentRow): Promise<Id<"thr"> | null> {
  if (row.firstMessageId === null) return null;
  const [thread] = await runtime.db.forWorkspace(workspaceOf(row)).select(threads, {
    where: eq(threads.originMessageId, row.firstMessageId),
    limit: 1,
  });
  return (thread?.id ?? null) as Id<"thr"> | null;
}

async function messageOf(
  context: EngineContext,
  row: EnrollmentRow,
  step: StepRow,
  campaign: CampaignRow | null,
  workspaceFooter: CampaignFooter | null,
): Promise<OutboundMessage> {
  const first = row.stepsSent === 0;
  const lastRfcId = row.rfcMessageIds.at(-1) ?? null;
  // A campaign's footer, else the workspace's (CR-123, FLOW-2).
  const footed = withFooter(step.body, campaign?.footer ?? workspaceFooter);
  return {
    workspaceId: workspaceOf(row),
    mailboxId: row.mailboxId,
    idempotencyKey: `${row.id}:${step.position}`,
    purpose: "cold",
    firstEmail: first,
    to: [{ address: row.address, name: row.name }],
    template: {
      kind: "inline",
      subject: first
        ? (campaignSubject(campaign, row.id) ?? step.subject ?? "")
        : FOLLOW_UP_SUBJECT,
      body: footed.body,
    },
    values: {
      data: { ...row.values.data, ...footed.data, [THREAD_SUBJECT_SLOT]: row.threadSubject },
      ai: row.values.ai,
    },
    thread: first
      ? null
      : {
          threadId: await threadIdOf(context.runtime, row),
          inReplyTo: lastRfcId,
          references: row.rfcMessageIds,
          providerThreadId: row.providerThreadId,
        },
    senderUserId: row.enrolledBy,
    actor: "system",
    correlationId: context.correlationId,
  };
}

async function retryLater(change: ChangeContext, row: EnrollmentRow, now: number) {
  const attempts = await countAttempt(change, row);
  const delay = RETRY_DELAYS_SECONDS[attempts - 1];
  if (delay === undefined) return await stopped(change, row, "send_failed");
  return waitUntil(now, now + delay * MS_PER_SECOND);
}

async function sendStep(
  context: EngineContext,
  change: ChangeContext,
  row: EnrollmentRow,
  steps: readonly StepRow[],
  step: StepRow,
  campaign: CampaignRow | null,
  footer: CampaignFooter | null,
): Promise<CheckResult> {
  const { runtime } = context;
  const outcome = await context.send(await messageOf(context, row, step, campaign, footer));
  const now = runtime.now();
  switch (outcome.outcome) {
    case "sent":
    case "already_sent": {
      const first = row.stepsSent === 0;
      const stored = first
        ? await findMessage(runtime.db, workspaceOf(row), outcome.messageId)
        : null;
      const next = await recordSent(change, row, {
        messageId: outcome.messageId,
        rfcMessageId: outcome.rfcMessageId,
        sentAt: outcome.sentAt,
        providerThreadId: outcome.providerThreadId,
        subject: stored?.subject ?? null,
        last: step.position >= steps.length,
      });
      return next.status === "completed" ? ended(next) : { done: false, waitMs: 0 };
    }
    case "deferred":
      return waitUntil(now, outcome.retryAt);
    case "blocked":
      if (RECOVERABLE_BLOCKS.has(outcome.reason)) return await held(change, row, now);
      return await stopped(change, row, BLOCK_STOPS[outcome.reason]);
    case "failed":
      if (!outcome.retryable) {
        await stopEnrollment(change, row, "send_failed", outcome.messageId);
        return ended({ ...row, status: "stopped" });
      }
      return await retryLater(change, row, now);
    case "in_progress":
      return await retryLater(change, row, now);
  }
}

/** Holds the run (`sending_blocked`) until SEQUENCE_BLOCKED_RETRY_HOURS, or until woken. */
async function held(change: ChangeContext, row: EnrollmentRow, now: number) {
  const resumeAt = now + SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR;
  await pauseEnrollment(change, row, "sending_blocked", { resumeAt });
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
  const resumesItself =
    row.pauseReason === "out_of_office" || row.pauseReason === "sending_blocked";
  if (resumesItself && row.resumeAt !== null && row.resumeAt <= now)
    return (await resumeEnrollment(change, row)) ?? row;
  return row.resumeAt === null ? waitLong : waitUntil(now, row.resumeAt);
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

  const reply = await newReplyFor(runtime.db, row);
  if (reply !== null) {
    await pauseEnrollment(change, row, "reply");
    return waitLong;
  }
  if (
    row.companyDomain !== null &&
    (await companyStopped(runtime.db, params.workspaceId, row.companyDomain))
  ) {
    return await stopped(change, row, "company_replied");
  }
  const campaign = await campaignOfSequence(runtime.db, params.workspaceId, row.sequenceId);
  if (campaignHolds(campaign)) return waitLong;
  if (await onDoNotContact(runtime.db, params.workspaceId, row.companyDomain))
    return await stopped(change, row, "do_not_contact");

  const due = dueAt(row, step);
  if (due > now) return waitUntil(now, due);
  const policy = await stepPolicy(runtime, logger, params.workspaceId, row.mailboxId as Id<"mbx">);
  if (policy.paused) return await held(change, row, now);
  if (!policy.testMailbox) {
    const opens = nextWindowOpening(now, row.timeZone, policy.window);
    if (opens !== null && opens > now) return waitUntil(now, opens);
  }
  if (row.contactId !== null) {
    const gate = context.addressGate ?? (await workerAddressGate(runtime, logger));
    if (!(await gate(params.workspaceId, row.address)).allowed)
      return await stopped(change, row, "address_not_enrollable");
  }
  return await sendStep(context, change, row, steps, step, campaign, policy.footer);
}
