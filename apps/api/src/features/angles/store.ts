/**
 * The angle rows (F-040): one per contact and research run. A row and its
 * `angle.drafted` commit in one batch (CL-ARCH-06); a run's angle for a
 * contact is written once, so a step the Workflow runs again skips it.
 */
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import {
  and,
  angleReviews,
  angles,
  asc,
  desc,
  eq,
  not,
  type AngleTemplate,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { WrittenAnswer } from "./answer.ts";
import { failedChecks, type AngleReading } from "./check/checker.ts";
import type { AngleCheck, AngleFlagReason } from "./events.ts";

export type AngleRow = Row<typeof angles>;
export type AngleFields = Omit<AngleRow, "workspaceId" | "createdAt" | "updatedAt">;

/** The contact's angle from one research run, or null. */
export async function angleFor(
  workspace: ScopedRepository,
  contactId: string,
  runId: string,
): Promise<AngleRow | null> {
  const [row] = await workspace.select(angles, {
    where: and(eq(angles.contactId, contactId), eq(angles.runId, runId)),
    limit: 1,
  });
  return row ?? null;
}

/**
 * The angle of the email they were approved for last, which is the one they
 * answer (CR-222); without one, their newest that passed every check, or null.
 */
export async function latestReadyAngle(
  workspace: ScopedRepository,
  contactId: string,
): Promise<AngleRow | null> {
  const [approved] = await workspace.select(angleReviews, {
    where: and(eq(angleReviews.contactId, contactId), eq(angleReviews.decision, "approved")),
    orderBy: [desc(angleReviews.reviewedAt)],
    limit: 1,
  });
  const sent = approved === undefined ? null : await angleFor(workspace, contactId, approved.runId);
  if (sent !== null) return sent;
  const [row] = await workspace.select(angles, {
    where: and(eq(angles.contactId, contactId), eq(angles.status, "ready")),
    orderBy: [desc(angles.writtenAt)],
    limit: 1,
  });
  return row ?? null;
}

/** The angles one research run wrote for a company's contacts (at most MAX_CONTACTS_PER_COMPANY). */
export async function runAngles(
  workspace: ScopedRepository,
  companyId: string,
  runId: string,
): Promise<AngleRow[]> {
  return await workspace.select(angles, {
    where: and(eq(angles.companyId, companyId), eq(angles.runId, runId)),
    orderBy: [asc(angles.contactId)],
    limit: MAX_CONTACTS_PER_COMPANY,
  });
}

/** Who the angle is for and what it was written from. */
export interface AngleBase {
  readonly contactId: string;
  readonly companyId: string;
  readonly runId: string;
  readonly personaId: string;
  readonly personaVersion: number;
  readonly offerId: string | null;
  readonly offerVersion: number | null;
  readonly template: AngleTemplate;
}

export interface AngleOutcome {
  readonly status: "ready" | "flagged";
  readonly reason: AngleFlagReason | null;
  /** The checks it failed. */
  readonly checks: AngleCheck[];
}

/** Where an answer lands: ready when it passed every check, else flagged for a person. */
export function outcomeOf({ failures }: AngleReading): AngleOutcome {
  const passed = failures.length === 0;
  return {
    status: passed ? "ready" : "flagged",
    reason: passed ? null : "check_failed",
    checks: failedChecks(failures),
  };
}

/** The row an answer ends in, ready or flagged. */
export function angleFieldsOf(
  base: AngleBase,
  { answer, reading, provider, model, promptVersion }: WrittenAnswer,
  now: number,
): AngleFields {
  const failures = reading.failures.map(({ check, detail }) => ({ check, detail }));
  const { status, reason } = outcomeOf(reading);
  return {
    ...base,
    template: {
      subject: base.template.subject,
      body: base.template.body,
      ...((base.template.followUps ?? []).length === 0
        ? {}
        : { followUps: base.template.followUps }),
    },
    status,
    reason,
    useCase: answer.use_case,
    pain: answer.pain,
    whyNow: answer.whyNow ?? null,
    doubt: answer.doubt ?? null,
    slots: reading.slots,
    subject: reading.email?.subject ?? null,
    body: reading.email?.text ?? null,
    claims: reading.claims,
    failedChecks: failures,
    attemptChecks: [failures],
    attempts: 1,
    model,
    provider,
    promptVersion,
    writtenAt: now,
    editedSlots: null,
    editedBy: null,
    editedByAgent: null,
    editedAt: null,
    autoRefused: null,
  };
}

/** Writes new words over the run's earlier angle for the contact, unless someone has decided on it (CR-185). */
export function replaceAngleQuery(
  workspace: ScopedRepository,
  fields: AngleFields,
): ScopedQuery<unknown> {
  return workspace.update(
    angles,
    fields,
    and(
      eq(angles.contactId, fields.contactId),
      eq(angles.runId, fields.runId),
      not(
        workspace.exists(
          angleReviews,
          and(eq(angleReviews.contactId, angles.contactId), eq(angleReviews.runId, angles.runId)),
        ),
      ),
    ),
  );
}

export function insertAngleQuery(
  workspace: ScopedRepository,
  fields: AngleFields,
): ScopedQuery<unknown> {
  return workspace.insert(angles, fields);
}
