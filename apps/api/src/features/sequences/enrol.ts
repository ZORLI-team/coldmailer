/**
 * Manual enrolment by the contact's address (T-039 step 4; campaigns, T-053,
 * enrol through the same function later). The enrolment row, its
 * instance-wide address row (so a suppression finds it in every workspace)
 * and `enrollment.started` commit together; then its Workflow starts with
 * the request's API origin (unsubscribe links, CR-049) and correlation id.
 *
 * Refused: a workspace that is not active or a mailbox that cannot send
 * (`usableMailbox`), another member's private mailbox, an unknown sequence,
 * a suppressed address, an address already running in this workspace, or a
 * guard's refusal (`enrollmentGuards`: campaigns refuse do-not-contact
 * domains and companies another campaign holds, T-053); a guard's rows, and
 * the caller's `alongside` rows, commit in the enrolment's batch. A colleague of people held for a reply
 * that waits for triage is held by it too (CR-061).
 */
import { AppError, CORE_ERRORS, isAppError, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  campaignMailboxes,
  enrollments,
  eq,
  sequenceAddresses,
  type Database,
  type EnrollmentValues,
  type NewRow,
  type ScopedQuery,
} from "@ce/db";
import type { EventInput } from "@ce/core/events";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { findResource } from "../../platform/ownership/index.ts";
import { usableMailbox } from "../mailboxes/index.ts";
import { addressHashOf, isSuppressed } from "../suppression/index.ts";
import { companyDomainOf } from "./company.ts";
import { SEQUENCE_ERRORS } from "./errors.ts";
import { enrollmentStarted, type Cause } from "./events.ts";
import { enrollmentGuards } from "./guards.ts";
import type { SequenceRuns } from "./runs.ts";
import {
  companyRepliesSeenAt,
  findSequence,
  liveEnrollmentOf,
  type EnrollmentRow,
} from "./store.ts";
import { stopEnrollment } from "./transitions.ts";
import { normalizeAddress } from "../suppression/address.ts";

export interface EnrolRequest {
  readonly sequenceId: string;
  readonly mailboxId: Id<"mbx">;
  readonly address: string;
  readonly name: string | null;
  /** The prospect's IANA time zone. */
  readonly timeZone: string;
  readonly values: EnrollmentValues;
  readonly contactId?: Id<"ct"> | null;
  readonly companyId?: Id<"co"> | null;
  /**
   * The campaign whose pool the mailbox was picked from: a member's personal
   * mailbox in a pool was put there by that member, so anyone approving into
   * the campaign may send from it (CR-123, FLOW-6).
   */
  readonly poolOf?: string;
  /** Rows and events that commit in the enrolment's own batch (a review decision, CR-123 FLOW-9). */
  readonly alongside?: (row: EnrollmentRow) => {
    readonly queries: readonly ScopedQuery<unknown>[];
    readonly events: readonly EventInput[];
  };
}

export interface EnrolContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly runs: SequenceRuns;
  /** The API's origin, for the steps' unsubscribe links. */
  readonly baseUrl: string;
  readonly correlationId: string;
  /** The member enrolling: the steps carry their signature. */
  readonly userId: string;
}

async function assertMayUse(
  context: EnrolContext,
  workspaceId: Id<"ws">,
  request: Pick<EnrolRequest, "mailboxId" | "poolOf">,
) {
  const { db } = context.runtime;
  const { mailboxId } = request;
  await usableMailbox(db, workspaceId, mailboxId);
  const owner = await findResource(db, workspaceId, {
    resourceType: "mailbox",
    resourceId: mailboxId,
  });
  if (owner !== null && (owner.scope !== "personal" || owner.ownerId === context.userId)) return;
  if (owner !== null && request.poolOf !== undefined && (await inPool(db, workspaceId, request)))
    return;
  throw new AppError(SEQUENCE_ERRORS.mailboxNotAllowed, { details: { mailboxId } });
}

async function inPool(
  db: Database,
  workspaceId: Id<"ws">,
  request: Pick<EnrolRequest, "mailboxId" | "poolOf">,
): Promise<boolean> {
  const rows = await db.forWorkspace(workspaceId).select(campaignMailboxes, {
    where: and(
      eq(campaignMailboxes.campaignId, request.poolOf ?? ""),
      eq(campaignMailboxes.mailboxId, request.mailboxId),
    ),
    limit: 1,
  });
  return rows.length > 0;
}

export async function enrol(
  context: EnrolContext,
  workspaceId: Id<"ws">,
  request: EnrolRequest,
): Promise<EnrollmentRow> {
  const { runtime, logger } = context;
  await assertMayUse(context, workspaceId, request);
  const sequence = await findSequence(runtime.db, workspaceId, request.sequenceId);
  if (sequence === null) throw new AppError(SEQUENCE_ERRORS.notFound);
  const address = normalizeAddress(request.address);
  if (await isSuppressed(runtime.db, address)) throw new AppError(SEQUENCE_ERRORS.suppressed);
  const running = await liveEnrollmentOf(runtime.db, workspaceId, address);
  if (running !== null)
    throw new AppError(SEQUENCE_ERRORS.alreadyEnrolled, { details: { enrollmentId: running.id } });

  const id = runtime.newId("enr");
  const addressHash = await addressHashOf(address);
  const now = runtime.now();
  const companyDomain = companyDomainOf(address);
  const guarded = await enrollmentGuards.check(runtime, {
    workspaceId,
    enrollmentId: id,
    sequenceId: sequence.id,
    mailboxId: request.mailboxId,
    address,
    companyDomain,
    contactId: request.contactId ?? null,
    companyId: request.companyId ?? null,
    timeZone: request.timeZone,
    userId: context.userId,
    correlationId: context.correlationId,
  });
  const fields = {
    id,
    sequenceId: sequence.id,
    sequenceVersion: sequence.version,
    mailboxId: request.mailboxId,
    address,
    addressHash,
    name: request.name,
    companyDomain,
    contactId: request.contactId ?? null,
    companyId: request.companyId ?? null,
    timeZone: request.timeZone,
    values: request.values,
    status: "active" as const,
    pauseReason: null,
    resumeAt: null,
    stopReason: null,
    stepsSent: 0,
    lastSentAt: null,
    firstMessageId: null,
    threadSubject: null,
    rfcMessageIds: [],
    providerThreadId: null,
    repliesSeenAt: await companyRepliesSeenAt(runtime.db, workspaceId, companyDomain, now),
    sendAttempts: 0,
    enrolledBy: context.userId,
    endedAt: null,
  } satisfies NewRow<typeof enrollments>;
  const row: EnrollmentRow = {
    ...fields,
    workspaceId,
    createdAt: now,
    updatedAt: now,
    stage: null,
  };
  const workspace = runtime.db.forWorkspace(workspaceId);
  const uow = workspace
    .unitOfWork()
    .add(workspace.insert(enrollments, fields))
    .add(
      runtime.db.forInstance().insert(sequenceAddresses, {
        addressHash,
        enrollmentWorkspaceId: workspaceId,
        enrollmentId: id,
      }),
    );
  const extra = request.alongside?.(row) ?? { queries: [], events: [] };
  for (const query of [...guarded.queries, ...extra.queries]) uow.add(query);
  const cause: Cause = {
    correlationId: context.correlationId,
    causationId: null,
    actor: context.userId,
  };
  try {
    await commitAndDispatch(
      runtime,
      uow,
      [enrollmentStarted(runtime, row, cause), ...guarded.events, ...extra.events],
      logger,
    );
  } catch (error) {
    // Two enrolments of one address at once: the database keeps one (CR-123, DATA-1).
    const raced = isAppError(error) && error.code === CORE_ERRORS.conflict.code;
    const winner = raced ? await liveEnrollmentOf(runtime.db, workspaceId, address) : null;
    if (winner === null) throw error;
    throw new AppError(SEQUENCE_ERRORS.alreadyEnrolled, { details: { enrollmentId: winner.id } });
  }
  logger.info("contact enrolled", { enrollmentId: id, sequenceId: sequence.id });

  try {
    await context.runs.start({
      workspaceId,
      enrollmentId: id,
      baseUrl: context.baseUrl,
      correlationId: context.correlationId,
    });
  } catch (error) {
    const { code } = toAppError(error);
    logger.error("enrollment workflow not started", { enrollmentId: id, code });
    await stopEnrollment({ runtime, logger, cause }, row, "not_started");
    throw isAppError(error) && error.code === SEQUENCE_ERRORS.workflowUnavailable.code
      ? error
      : new AppError(SEQUENCE_ERRORS.workflowUnavailable, { cause: error });
  }
  return row;
}
