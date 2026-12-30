/**
 * Creating and changing a campaign (F-042): it ties an offer, a persona at
 * one of its versions (a version never changes once saved, AC-F034-2), a
 * sequence that no other campaign runs, a pool of mailboxes the member may
 * use (their own or shared ones), A/B subject lines for the first email and
 * the compliance footer. A campaign starts as a draft; its sequence can be
 * swapped only then, and only while nobody is enrolled (CR-220), since its
 * enrolments are its sequence's. A change to
 * the pool lets enrolments waiting for a removed mailbox go on from the
 * pool (AC-F018-4).
 */
import { AppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import {
  campaignMailboxes,
  campaigns,
  eq,
  type CampaignFooter,
  type NewRow,
  type ScopedQuery,
} from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { PersonaViewer } from "../personas/index.ts";
import type { SequenceRuns } from "../sequences/runs.ts";
import {
  assertNobodyEnrolled,
  assertPool,
  assertSequenceFree,
  assertStillLaunchable,
  targetOf,
} from "./definition-checks.ts";
import { CAMPAIGN_ERRORS } from "./errors.ts";
import { campaignCreated, type CampaignCause } from "./events.ts";
import { reassignWaiting } from "./pool.ts";
import { findCampaign, type CampaignRow } from "./store.ts";

export interface CampaignInput {
  readonly name: string;
  readonly personaId: string;
  /** The persona version; left out, its current one. */
  readonly personaVersion?: number | undefined;
  /** Left out, the persona version's offer. */
  readonly offerId?: string | null | undefined;
  readonly sequenceId: string;
  readonly mailboxIds: readonly string[];
  readonly subjects: readonly string[];
  readonly footer: CampaignFooter | null;
  /** The last day its emails may leave (CR-260); left out or null, it goes on. */
  readonly endsOn?: string | null | undefined;
}

export type CampaignChanges = Partial<CampaignInput>;

export interface CampaignContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly member: PersonaViewer;
  readonly correlationId: string;
  /** The enrolments' Workflows, woken when they may go on. */
  readonly runs: SequenceRuns;
}

const causeOf = (context: CampaignContext): CampaignCause => ({
  actor: context.member.userId,
  correlationId: context.correlationId,
});

/** The pool's rows; a mailbox already there keeps who added it. */
function poolRows(
  campaignId: string,
  mailboxIds: readonly string[],
  userId: string,
  kept: ReadonlyMap<string, string> = new Map(),
) {
  return [...new Set(mailboxIds)].map((mailboxId) => ({
    campaignId,
    mailboxId,
    addedBy: kept.get(mailboxId) ?? userId,
  }));
}

export async function createCampaign(
  context: CampaignContext,
  input: CampaignInput,
): Promise<CampaignRow> {
  const { runtime, logger, member } = context;
  const target = await targetOf(context, input);
  await assertSequenceFree(context, input.sequenceId, null);
  await assertPool(context, input.mailboxIds);
  const id = runtime.newId("cmp");
  const now = runtime.now();
  const fields = {
    id,
    name: input.name,
    offerId: target.offerId,
    personaId: input.personaId,
    personaVersion: target.personaVersion,
    sequenceId: input.sequenceId,
    subjects: [...input.subjects],
    footer: input.footer,
    status: "draft" as const,
    createdBy: member.userId,
    updatedBy: member.userId,
    launchedAt: null,
    launchedBy: null,
    pausedAt: null,
    endsOn: input.endsOn ?? null,
    archivedAt: null,
    archivedBy: null,
  } satisfies NewRow<typeof campaigns>;
  const row: CampaignRow = {
    ...fields,
    workspaceId: member.workspaceId,
    createdAt: now,
    updatedAt: now,
  };
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const uow = workspace.unitOfWork().add(workspace.insert(campaigns, fields));
  const pool = poolRows(id, input.mailboxIds, member.userId);
  if (pool.length > 0) uow.add(workspace.insert(campaignMailboxes, pool));
  await commitAndDispatch(
    runtime,
    uow,
    [campaignCreated(runtime, member.workspaceId, row, causeOf(context))],
    logger,
  );
  logger.info("campaign created", { campaignId: id });
  return row;
}

export async function updateCampaign(
  context: CampaignContext,
  campaignId: string,
  changes: CampaignChanges,
): Promise<CampaignRow> {
  const { runtime, logger, member } = context;
  const current = await findCampaign(runtime.db, member.workspaceId, campaignId);
  if (current === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
  // An archived campaign is finished: it keeps what it was (T-080).
  if (current.status === "archived")
    throw new AppError(CAMPAIGN_ERRORS.wrongState, { details: { status: current.status } });
  await assertStillLaunchable(context, current, changes);
  const target = await targetOf(
    context,
    {
      personaId: changes.personaId ?? current.personaId,
      personaVersion:
        changes.personaVersion ??
        (changes.personaId === undefined ? current.personaVersion : undefined),
      offerId: changes.offerId === undefined ? current.offerId : changes.offerId,
    },
    current,
  );
  const sequenceId = changes.sequenceId ?? current.sequenceId;
  if (sequenceId !== current.sequenceId) {
    if (current.status !== "draft") throw new AppError(CAMPAIGN_ERRORS.wrongState);
    await assertNobodyEnrolled(context, current);
    await assertSequenceFree(context, sequenceId, current.id);
  }
  const kept =
    changes.mailboxIds === undefined
      ? new Map<string, string>()
      : new Map(
          (
            await runtime.db
              .forWorkspace(member.workspaceId)
              .select(campaignMailboxes, { where: eq(campaignMailboxes.campaignId, current.id) })
          ).map((row) => [row.mailboxId, row.addedBy]),
        );
  if (changes.mailboxIds !== undefined) await assertPool(context, changes.mailboxIds, kept);
  const fields = {
    name: changes.name ?? current.name,
    personaId: changes.personaId ?? current.personaId,
    personaVersion: target.personaVersion,
    offerId: target.offerId,
    sequenceId,
    subjects: changes.subjects === undefined ? current.subjects : [...changes.subjects],
    footer: changes.footer === undefined ? current.footer : changes.footer,
    endsOn: changes.endsOn === undefined ? current.endsOn : changes.endsOn,
    updatedBy: member.userId,
  };
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const queries: ScopedQuery<unknown>[] = [
    workspace.update(campaigns, fields, eq(campaigns.id, current.id)),
  ];
  if (changes.mailboxIds !== undefined) {
    queries.push(workspace.delete(campaignMailboxes, eq(campaignMailboxes.campaignId, current.id)));
    const pool = poolRows(current.id, changes.mailboxIds, member.userId, kept);
    if (pool.length > 0) queries.push(workspace.insert(campaignMailboxes, pool));
  }
  await runtime.db.batch(queries);
  logger.info("campaign changed", { campaignId: current.id });
  const next: CampaignRow = { ...current, ...fields, updatedAt: runtime.now() };
  if (changes.mailboxIds !== undefined && changes.mailboxIds.length > 0)
    await reassignWaiting(
      { runtime, logger, runs: context.runs, cause: { ...causeOf(context), causationId: null } },
      member.workspaceId,
      next,
    );
  return next;
}
