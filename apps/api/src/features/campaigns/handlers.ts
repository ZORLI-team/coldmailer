/**
 * The campaigns' event handlers (F-042), registered in
 * `src/events/handlers/index.ts`: `campaign.launched` and
 * `campaign.resumed` wake every running or waiting enrolment of the
 * campaign's sequence, whose Workflows waited while it was a draft or
 * paused (AC-F042-4). Waking is idempotent: a Workflow reads its enrolment
 * again and goes on from where it was. `campaign.archived` (T-080) stops
 * every running or held enrolment of the campaign's sequence as stopped by
 * the person who archived it, releases any claim an enrolment made while
 * the archive committed, and wakes the stopped ones' Workflows so they end;
 * a redelivery finds nothing left to stop. Only the campaign's own
 * enrolments are touched (made while it ran the sequence): once a newer
 * campaign runs it, an old archive's batches leave the newer one's alone,
 * and its launch wakes none of the old (CR-139).
 *
 * Each queue message handles at most CAMPAIGN_FANOUT_BATCH_SIZE enrolments
 * (CR-123, PERF-9): when more are left, `campaign.batch_queued` names where
 * the next batch starts, and its handler goes on the same way.
 */
import { CAMPAIGN_FANOUT_BATCH_SIZE } from "@ce/core/constants";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, asc, campaigns, companyClaims, enrollments, eq, gt, gte, inArray, lte } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { workerDeps, type SequenceDeps } from "../sequences/deps.ts";
import { wakeAll, workspaceOf } from "../sequences/handlers.ts";
import { LIVE_STATUSES, type EnrollmentRow } from "../sequences/store.ts";
import { stopEnrollment, type ChangeContext } from "../sequences/transitions.ts";

export const CAMPAIGN_HANDLERS = Object.freeze({
  enrollmentsWoken: "campaigns.enrollments_woken",
  enrollmentsStopped: "campaigns.enrollments_stopped",
  batchContinued: "campaigns.batch_continued",
});

type Action = "wake" | "stop";

const payloadSchema = z.object({ campaignId: idSchema("cmp"), sequenceId: idSchema("seq") });
const batchSchema = payloadSchema.extend({
  action: z.enum(["wake", "stop"]),
  after: idSchema("enr"),
});

interface Batch {
  readonly campaignId: string;
  readonly sequenceId: string;
  readonly action: Action;
  readonly after: string | null;
}

/** One batch of the sequence's live enrolments, after `after`, in id order. */
async function liveBatch(
  deps: SequenceDeps,
  workspaceId: Id<"ws">,
  batch: Batch,
): Promise<EnrollmentRow[]> {
  const runtime = await deps.runtime();
  const workspace = runtime.db.forWorkspace(workspaceId);
  const [campaign] = await workspace.select(campaigns, {
    where: eq(campaigns.id, batch.campaignId),
    limit: 1,
  });
  if (campaign === undefined) return [];
  return await workspace.select(enrollments, {
    where: and(
      eq(enrollments.sequenceId, batch.sequenceId),
      gte(enrollments.createdAt, campaign.createdAt),
      campaign.archivedAt === null ? undefined : lte(enrollments.createdAt, campaign.archivedAt),
      inArray(enrollments.status, LIVE_STATUSES),
      batch.after === null ? undefined : gt(enrollments.id, batch.after),
    ),
    orderBy: [asc(enrollments.id)],
    limit: CAMPAIGN_FANOUT_BATCH_SIZE,
  });
}

/** Wakes or stops one batch; queues the next when this one was full, else finishes. */
async function runBatch(
  deps: SequenceDeps,
  event: EventEnvelope,
  context: HandlerContext,
  batch: Batch,
) {
  const runtime = await deps.runtime();
  const workspaceId = workspaceOf(event);
  const rows = await liveBatch(deps, workspaceId, batch);
  const change: ChangeContext = {
    runtime,
    logger: context.logger,
    cause: { correlationId: event.correlationId, causationId: event.id, actor: event.actor },
  };
  const changed: Id<"enr">[] = [];
  for (const row of rows) {
    const done =
      batch.action === "wake" ? row : await stopEnrollment(change, row, "stopped_by_person");
    if (done !== null) changed.push(row.id as Id<"enr">);
  }
  const last = rows.at(-1);
  if (last !== undefined && rows.length === CAMPAIGN_FANOUT_BATCH_SIZE)
    context.emit(
      context.followUp("campaign.batch_queued", {
        subject: `campaign:${batch.campaignId}`,
        payload: {
          campaignId: batch.campaignId,
          sequenceId: batch.sequenceId,
          action: batch.action,
          after: last.id,
        },
      }),
    );
  else if (batch.action === "stop")
    context.add(
      context.repository.delete(companyClaims, eq(companyClaims.campaignId, batch.campaignId)),
    );
  await wakeAll(deps, context, changed);
}

function firstBatch(name: string, action: Action, deps: SequenceDeps): EventHandler {
  return Object.freeze({
    name,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const parsed = parseWith(payloadSchema, event.payload, { source: `${event.type} payload` });
      await runBatch(deps, event, context, { ...parsed, action, after: null });
    },
  } satisfies EventHandler);
}

export function enrollmentWaker(deps: SequenceDeps = workerDeps): EventHandler {
  return firstBatch(CAMPAIGN_HANDLERS.enrollmentsWoken, "wake", deps);
}

export function enrollmentsStopper(deps: SequenceDeps = workerDeps): EventHandler {
  return firstBatch(CAMPAIGN_HANDLERS.enrollmentsStopped, "stop", deps);
}

/** `campaign.batch_queued`: the next batch of a launch, resume or archive. */
export function batchContinuer(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: CAMPAIGN_HANDLERS.batchContinued,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const batch = parseWith(batchSchema, event.payload, { source: `${event.type} payload` });
      await runBatch(deps, event, context, batch);
    },
  } satisfies EventHandler);
}
