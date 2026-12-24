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
import { failedChecks } from "./check/checker.ts";
import type { AngleCheck, AngleFlagReason } from "./events.ts";
import { ANGLE_PROMPT_VERSION } from "./prompts/angle-v6.ts";
import type { AngleWriting } from "./write.ts";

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

/** The contact's newest angle that passed every check, or null. */
export async function latestReadyAngle(
  workspace: ScopedRepository,
  contactId: string,
): Promise<AngleRow | null> {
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
  /** The checks the last try failed. */
  readonly checks: AngleCheck[];
}

/** Where a writing lands: ready when the last try passed every check, else flagged with why. */
export function outcomeOf(writing: AngleWriting): AngleOutcome {
  const failures = writing.attempts.at(-1)?.reading.failures ?? [];
  const reason = writing.failure ?? (failures.length > 0 ? "check_failed" : null);
  return { status: reason === null ? "ready" : "flagged", reason, checks: failedChecks(failures) };
}

/** The row an angle writing ends in: its last try, ready or flagged. */
export function angleFieldsOf(
  base: AngleBase,
  writing: AngleWriting,
  now: number,
  promptVersion: string = ANGLE_PROMPT_VERSION,
): AngleFields {
  const last = writing.attempts.at(-1);
  const failures = last?.reading.failures ?? [];
  const { status, reason } = outcomeOf(writing);
  return {
    ...base,
    template: { subject: base.template.subject, body: base.template.body },
    status,
    reason,
    useCase: last?.answer.use_case ?? null,
    pain: last?.answer.pain ?? null,
    slots: last?.reading.slots ?? {},
    subject: last?.reading.email?.subject ?? null,
    body: last?.reading.email?.text ?? null,
    claims: last?.reading.claims ?? [],
    failedChecks: failures.map((failure) => ({ check: failure.check, detail: failure.detail })),
    attemptChecks: writing.attempts.map(({ reading }) =>
      reading.failures.map(({ check, detail }) => ({ check, detail })),
    ),
    attempts: writing.attempts.length,
    model: last?.model ?? null,
    provider: last?.provider ?? null,
    promptVersion: last === undefined ? null : promptVersion,
    writtenAt: now,
    editedSlots: null,
    editedBy: null,
    editedByAgent: null,
    editedAt: null,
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
