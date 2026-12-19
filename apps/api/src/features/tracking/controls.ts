/**
 * Tracking's controls at campaign, step and link level (D-011), on top of
 * the workspace's `tracking` section. For a cold email the most specific
 * level that says something wins: the step's switch, else the campaign's,
 * else the workspace's; nothing is tracked unless the workspace has
 * tracking enabled. Untracked links add up across the levels.
 *
 * A sequence step's email is known by the idempotency key the sequence
 * engine sends it with, `<enrolment id>:<position>` (F-024): the enrolment
 * names the sequence and its version, the prospect's time zone and company
 * domain, and its sequence's campaign, if any. A step's controls belong to
 * one version of its sequence (CR-139), so a later version that moves its
 * steps never hands one step's controls to another.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { idSchema, type Id } from "@ce/core/ids";
import {
  and,
  auditLog,
  campaigns,
  enrollments,
  eq,
  trackingControls,
  type Database,
  type Row,
  type TrackingControlTarget,
} from "@ce/db";
import type { TrackingSettings } from "./settings.ts";
import { enrollmentCampaign } from "../sequences/index.ts";

export type ControlRow = Row<typeof trackingControls>;

/** Where a cold email comes from, when a sequence sent it. */
export interface EmailSource {
  readonly enrollmentId: Id<"enr">;
  readonly sequenceId: string;
  readonly version: number;
  readonly position: number;
  readonly campaignId: string | null;
  readonly timeZone: string | null;
  readonly companyDomain: string | null;
}

const STEP_KEY = /^(enr_[0-9A-Z]+):([1-9][0-9]*)$/;

/** The enrolment and campaign behind a sequence step's idempotency key; null for anything else. */
export async function sourceOf(
  db: Database,
  workspaceId: Id<"ws">,
  idempotencyKey: string,
): Promise<EmailSource | null> {
  const match = STEP_KEY.exec(idempotencyKey);
  const enrollmentId = idSchema("enr").safeParse(match?.[1]);
  if (match === null || !enrollmentId.success) return null;
  const workspace = db.forWorkspace(workspaceId);
  const [enrollment] = await workspace.select(enrollments, {
    where: eq(enrollments.id, enrollmentId.data),
    limit: 1,
  });
  if (enrollment === undefined) return null;
  const [campaign] = await workspace.select(campaigns, enrollmentCampaign(enrollment));
  return {
    enrollmentId: enrollmentId.data,
    sequenceId: enrollment.sequenceId,
    version: enrollment.sequenceVersion,
    position: Number(match[2]),
    campaignId: campaign?.id ?? null,
    timeZone: enrollment.timeZone,
    companyDomain: enrollment.companyDomain,
  };
}

/** What a control is for: a campaign (version and position 0), or one step of one sequence version. */
export interface ControlTarget {
  readonly target: TrackingControlTarget;
  readonly targetId: string;
  readonly version: number;
  readonly position: number;
}

function control(target: ControlTarget) {
  return and(
    eq(trackingControls.target, target.target),
    eq(trackingControls.targetId, target.targetId),
    eq(trackingControls.version, target.version),
    eq(trackingControls.position, target.position),
  );
}

export async function findControl(
  db: Database,
  workspaceId: Id<"ws">,
  target: ControlTarget,
): Promise<ControlRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(trackingControls, {
    where: control(target),
    limit: 1,
  });
  return row ?? null;
}

export interface Tracking {
  readonly opens: boolean;
  readonly clicks: boolean;
  readonly untrackedLinks: readonly string[];
}

/** What one email tracks, from the workspace, campaign and step levels. */
export function effectiveTracking(
  workspace: TrackingSettings,
  campaign: ControlRow | null,
  step: ControlRow | null,
): Tracking {
  if (!workspace.enabled) return { opens: false, clicks: false, untrackedLinks: [] };
  return {
    opens: step?.opens ?? campaign?.opens ?? workspace.opens,
    clicks: step?.clicks ?? campaign?.clicks ?? workspace.clicks,
    untrackedLinks: [
      ...workspace.untrackedLinks,
      ...(campaign?.untrackedLinks ?? []),
      ...(step?.untrackedLinks ?? []),
    ],
  };
}

/** The controls of the email's campaign and step (none for an email no sequence sent). */
export async function controlsOf(
  db: Database,
  workspaceId: Id<"ws">,
  source: EmailSource | null,
): Promise<{ campaign: ControlRow | null; step: ControlRow | null }> {
  if (source === null) return { campaign: null, step: null };
  const [campaign, step] = await Promise.all([
    source.campaignId === null
      ? Promise.resolve(null)
      : findControl(db, workspaceId, {
          target: "campaign",
          targetId: source.campaignId,
          version: 0,
          position: 0,
        }),
    findControl(db, workspaceId, {
      target: "step",
      targetId: source.sequenceId,
      version: source.version,
      position: source.position,
    }),
  ]);
  return { campaign, step };
}

export interface ControlChange {
  readonly opens: boolean | null;
  readonly clicks: boolean | null;
  readonly untrackedLinks: readonly string[];
}

/** Writes a campaign's or step's controls, with an audit entry, in one batch. */
export async function saveControl(
  db: Database,
  change: { workspaceId: Id<"ws">; actor: string; correlationId: string },
  target: ControlTarget,
  values: ControlChange,
): Promise<ControlRow> {
  const before = await findControl(db, change.workspaceId, target);
  const workspace = db.forWorkspace(change.workspaceId);
  const fields = { ...values, untrackedLinks: [...values.untrackedLinks], updatedBy: change.actor };
  await db.batch([
    workspace.insert(trackingControls, { ...target, ...fields }, { ignoreConflicts: true }),
    workspace.update(trackingControls, fields, control(target)),
    workspace.insert(auditLog, {
      actor: change.actor,
      action: "tracking.controls_changed",
      subject: `${target.target}:${target.targetId}${target.target === "step" ? `:${String(target.position)}` : ""}`,
      before: before === null ? null : snapshot(before),
      after: { ...values },
      correlationId: change.correlationId,
    }),
  ]);
  const saved = await findControl(db, change.workspaceId, target);
  if (saved === null) throw new AppError(CORE_ERRORS.unexpected);
  return saved;
}

function snapshot(row: ControlRow): ControlChange {
  return { opens: row.opens, clicks: row.clicks, untrackedLinks: row.untrackedLinks };
}
