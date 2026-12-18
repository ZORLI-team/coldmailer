/**
 * Approving an angle (AC-F041-1, AC-F041-3): the person may change the
 * text of its AI slots first (an edit); then the contact is enrolled in
 * the campaign that targets the angle's persona (or the one named: its
 * sequence, from its mailbox pool, T-053), or in a sequence and mailbox
 * named outside any campaign, through the sequence engine's `enrol`
 * (company claims and do-not-contact domains guard it), with the slot texts as its `ai`
 * values and the contact's facts as its data values. Before that, the
 * contact's address must pass `enrollableAddress` (checked again when
 * stale, CR-074), every slot the sequence's emails need must be filled,
 * and a flagged angle must have been edited. The decision and
 * `angle.approved` (with `edited`) commit in the enrolment's batch, so an
 * enrolment never stands without its decision (CR-123 FLOW-9); one whose
 * Workflow did not start takes the decision back.
 */
import { AppError, isAppError, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { slotsOf } from "@ce/core/templates";
import { and, eq, fitScores } from "@ce/db";
import { findEnrollment, type EnrollmentRow } from "../sequences/store.ts";
import { commitAndDispatch } from "../../events/publish.ts";
import { angleFor, dataValuesOf, type AngleRow } from "../angles/index.ts";
import { enrollableAddress, type GateContext } from "../contacts/index.ts";
import type { PersonaViewer } from "../personas/visible.ts";
import { campaignForPersona, enrolInCampaign, type CampaignRow } from "../campaigns/index.ts";
import {
  assertFooterFor,
  enrol,
  SEQUENCE_ERRORS,
  sequenceDefinition,
  type EnrolContext,
} from "../sequences/index.ts";
import { aiSlotsOf, decisionOf } from "./detail.ts";
import { REVIEW_ERRORS } from "./errors.ts";
import { angleApproved } from "./events.ts";
import { visiblePersonaIds } from "./queue.ts";
import {
  companiesById,
  contactsById,
  deleteReviewQuery,
  insertReviewQuery,
  reviewOf,
} from "./store.ts";

export interface ApproveInput {
  readonly contactId: string;
  readonly runId: string;
  readonly campaignId?: string | undefined;
  /** Outside a campaign: the sequence and mailbox, named together. */
  readonly sequenceId?: string | undefined;
  readonly mailboxId?: string | undefined;
  readonly timeZone?: string | undefined;
  /** Changed AI slot texts, by slot name; left out, the angle's own are used. */
  readonly slots?: Readonly<Record<string, string>> | undefined;
}

export interface ApproveContext {
  readonly enrolling: EnrolContext & { readonly workspaceId: Id<"ws"> };
  readonly gate: GateContext;
}

/** The angle a decision is about, if it exists and the member may see its persona. */
export async function decidableAngle(
  enrolling: Pick<EnrolContext, "runtime">,
  member: PersonaViewer,
  contactId: string,
  runId: string,
): Promise<AngleRow> {
  const { db } = enrolling.runtime;
  const angle = await angleFor(db.forWorkspace(member.workspaceId), contactId, runId);
  if (
    angle === null ||
    !(await visiblePersonaIds(db, member, [angle.personaId])).has(angle.personaId)
  )
    throw new AppError(REVIEW_ERRORS.notFound);
  if ((await reviewOf(db.forWorkspace(member.workspaceId), contactId, runId)) !== null)
    throw new AppError(REVIEW_ERRORS.alreadyReviewed);
  // Only what the review list offers: the run that scored the company, while it fits (CR-139).
  const [fit] = await db.forWorkspace(member.workspaceId).select(fitScores, {
    where: and(eq(fitScores.companyId, angle.companyId), eq(fitScores.personaId, angle.personaId)),
    limit: 1,
  });
  if (fit?.runId !== angle.runId || fit.status !== "accepted")
    throw new AppError(REVIEW_ERRORS.angleStale, { details: { fit: fit?.status ?? null } });
  return angle;
}

/** The slot texts to enrol with, and whether the person changed any. */
export function approvedSlots(angle: AngleRow, changes: Readonly<Record<string, string>> = {}) {
  const names = aiSlotsOf(angle);
  // A slot the template lacks may come back as the AI wrote it; only a change to one is refused.
  const unknown = Object.keys(changes).filter(
    (name) => !names.includes(name) && changes[name] !== angle.slots[name],
  );
  if (unknown.length > 0) throw new AppError(REVIEW_ERRORS.slotUnknown, { details: { unknown } });
  const slots: Record<string, string> = {};
  for (const name of names) {
    const text = (changes[name] ?? angle.slots[name] ?? "").trim();
    if (text !== "") slots[name] = text;
  }
  // Dropping a slot the template lacks (check `slot_unknown`) changes what the AI wrote too.
  const edited =
    names.some((name) => (slots[name] ?? "") !== (angle.slots[name] ?? "").trim()) ||
    Object.keys(angle.slots).some((name) => !names.includes(name));
  if (angle.status === "flagged" && !edited)
    throw new AppError(REVIEW_ERRORS.flagged, { details: { reason: angle.reason } });
  return { slots, edited };
}

/** Refuses a sequence whose emails need a slot these values leave empty. */
async function assertSequenceFilled(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  sequenceId: string,
  values: { data: Record<string, string | null>; ai: Record<string, string> },
) {
  const { steps } = await sequenceDefinition(enrolling.runtime, workspaceId, sequenceId);
  const needed = slotsOf(...steps.flatMap((step) => [step.subject ?? "", step.body])).filter(
    (slot) => slot.required,
  );
  const missing = needed
    .filter(
      (slot) =>
        ((slot.kind === "ai" ? values.ai[slot.name] : values.data[slot.name]) ?? null) === null,
    )
    .map((slot) => (slot.kind === "ai" ? `ai:${slot.name}` : slot.name));
  if (missing.length > 0) throw new AppError(REVIEW_ERRORS.slotsMissing, { details: { missing } });
}

/** The campaign to enrol in, or the sequence and mailbox named outside any campaign. */
async function targetOf(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  personaId: string,
  input: ApproveInput,
): Promise<
  | { readonly kind: "campaign"; readonly campaign: CampaignRow }
  | { readonly kind: "sequence"; readonly sequenceId: string; readonly mailboxId: Id<"mbx"> }
> {
  if (input.sequenceId !== undefined && input.mailboxId !== undefined) {
    await assertFooterFor(enrolling.runtime, enrolling.logger, workspaceId, input.sequenceId);
    return {
      kind: "sequence",
      sequenceId: input.sequenceId,
      mailboxId: input.mailboxId as Id<"mbx">,
    };
  }
  const { db } = enrolling.runtime;
  const campaign = await campaignForPersona(db, workspaceId, personaId, input.campaignId);
  return { kind: "campaign", campaign };
}

/**
 * Enrols, or, when this contact already has the running enrolment (a retry
 * after the decision failed to save, or a second click), answers that one, so
 * the decision is recorded once and nobody is enrolled twice (CR-123, DATA-1).
 * A fresh enrolment commits the decision in its own batch (FLOW-9).
 */
async function enrolledOrRetried(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  contactId: string,
  start: () => Promise<EnrollmentRow>,
): Promise<{ readonly enrollment: EnrollmentRow; readonly fresh: boolean }> {
  try {
    return { enrollment: await start(), fresh: true };
  } catch (error) {
    if (!isAppError(error) || error.code !== SEQUENCE_ERRORS.alreadyEnrolled.code) throw error;
    const id = String(error.details["enrollmentId"] ?? "") as Id<"enr">;
    const running = await findEnrollment(enrolling.runtime.db, workspaceId, id);
    if (running?.contactId !== contactId) throw error;
    return { enrollment: running, fresh: false };
  }
}

/** Takes back a decision whose enrolment never started, so the person may approve again. */
async function undoDecision(enrolling: EnrolContext, workspaceId: Id<"ws">, angle: AngleRow) {
  const workspace = enrolling.runtime.db.forWorkspace(workspaceId);
  await deleteReviewQuery(workspace, angle.contactId, angle.runId).then(
    () => undefined,
    (error: unknown) => {
      enrolling.logger.error("approval not taken back", {
        contactId: angle.contactId,
        code: toAppError(error).code,
      });
    },
  );
}

export async function approveAngle(
  context: ApproveContext,
  member: PersonaViewer,
  input: ApproveInput,
) {
  const { enrolling, gate } = context;
  const { runtime, logger } = enrolling;
  const workspaceId = member.workspaceId;
  const angle = await decidableAngle(enrolling, member, input.contactId, input.runId);
  const { slots, edited } = approvedSlots(angle, input.slots);
  const workspace = runtime.db.forWorkspace(workspaceId);
  const [[contact], [company]] = await Promise.all([
    contactsById(workspace, [angle.contactId]),
    companiesById(workspace, [angle.companyId]),
  ]);
  const address = contact?.email ?? null;
  const verdict =
    address === null
      ? ({ allowed: false, reason: "not_checked" } as const)
      : await enrollableAddress(gate, workspaceId, address);
  if (!verdict.allowed || contact === undefined)
    throw new AppError(REVIEW_ERRORS.notEnrollable, {
      details: { reason: verdict.allowed ? "not_checked" : verdict.reason },
    });
  const timeZone = input.timeZone ?? contact.timeZone;
  if (timeZone === null) throw new AppError(REVIEW_ERRORS.timeZoneNeeded);
  const data = dataValuesOf({
    contact: { name: contact.name, firstName: contact.firstName },
    company: { name: company?.name ?? null, domain: company?.domain ?? verdict.email.domain },
  });
  const target = await targetOf(enrolling, workspaceId, angle.personaId, input);
  const sells = target.kind === "campaign" ? target.campaign.offerId : null;
  if (target.kind === "campaign" && sells !== null && sells !== angle.offerId)
    throw new AppError(REVIEW_ERRORS.offerDiffers, {
      details: { campaignId: target.campaign.id, offerId: target.campaign.offerId },
    });
  const sequenceId = target.kind === "campaign" ? target.campaign.sequenceId : target.sequenceId;
  await assertSequenceFilled(enrolling, workspaceId, sequenceId, { data, ai: slots });

  const request = {
    address: verdict.email.address,
    name: contact.name,
    timeZone,
    values: { data, ai: slots },
    contactId: angle.contactId as Id<"ct">,
    companyId: angle.companyId as Id<"co">,
  };
  const events = { ...runtime, actor: member.userId, correlationId: enrolling.correlationId };
  const fieldsOf = (enrollment: EnrollmentRow) => ({
    contactId: angle.contactId,
    runId: angle.runId,
    companyId: angle.companyId,
    personaId: angle.personaId,
    personaVersion: angle.personaVersion,
    decision: "approved" as const,
    reason: null,
    edited,
    slots,
    sequenceId: enrollment.sequenceId,
    mailboxId: enrollment.mailboxId,
    enrollmentId: enrollment.id,
    reviewedBy: member.userId,
    reviewedAt: runtime.now(),
  });
  const decided = (enrollment: EnrollmentRow) => ({
    queries: [insertReviewQuery(workspace, fieldsOf(enrollment))],
    events: [
      angleApproved(events, workspaceId, angle, {
        edited,
        sequenceId: enrollment.sequenceId,
        enrollmentId: enrollment.id,
      }),
    ],
  });
  const withDecision = { ...request, alongside: decided };
  const { enrollment, fresh } = await enrolledOrRetried(
    enrolling,
    workspaceId,
    angle.contactId,
    () =>
      (target.kind === "campaign"
        ? enrolInCampaign(enrolling, workspaceId, target.campaign, withDecision)
        : enrol(enrolling, workspaceId, {
            ...withDecision,
            sequenceId: target.sequenceId,
            mailboxId: target.mailboxId,
          })
      ).catch(async (error: unknown) => {
        if (isAppError(error) && error.code === SEQUENCE_ERRORS.workflowUnavailable.code)
          await undoDecision(enrolling, workspaceId, angle);
        throw error;
      }),
  );
  const fields = fieldsOf(enrollment);
  if (!fresh) {
    const recorded = await reviewOf(workspace, angle.contactId, angle.runId);
    if (recorded !== null) return decisionOf(recorded);
    const { queries, events: emitted } = decided(enrollment);
    const uow = workspace.unitOfWork();
    for (const query of queries) uow.add(query);
    await commitAndDispatch(runtime, uow, emitted, logger);
  }
  logger.info("angle approved", { contactId: angle.contactId, edited });
  return decisionOf({
    ...fields,
    workspaceId,
    createdAt: fields.reviewedAt,
    updatedAt: fields.reviewedAt,
  });
}
