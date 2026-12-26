/**
 * Moving a research batch on (CR-121), from the research queue: when it is
 * asked for, and each time one of its runs ends. While fewer than
 * RESEARCH_BATCH_CONCURRENCY of its runs are going, the next queued company
 * is claimed (marked `started` with a new run id, under the batch's
 * revision, so no company is started twice) and then researched with
 * `startResearch` under the batch's correlation id. A company whose run
 * started meanwhile, that is gone or that joined the do-not-contact list is
 * skipped with that reason. Once nothing is queued and none of its runs is
 * going, a batch asked to go on until none waits takes the next companies
 * (CR-233), after the last it had, so none comes twice; else it is `finished`; it is `stopped` early when a run finds no
 * credits (hosted mode, F-050), the workspace is archived, the persona
 * version is gone, or a person stops it: its queued companies are skipped
 * with that reason. Either way `research.batch_finished` says how it ended.
 */
import { RESEARCH_BATCH_CONCURRENCY } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { companies, eq, type ScopedRepository } from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/index.ts";
import {
  RESEARCH_ERRORS,
  startResearch,
  type ResearchRuns,
} from "../../../workflows/research/index.ts";
import { doNotContactLists } from "../../import/dnc.ts";
import type { BatchStopReason } from "./outcomes.ts";

import {
  batchById,
  briefsFor,
  changeBatch,
  waitingItems,
  withItem,
  writeIfUnchanged,
  type BatchItem,
  type BatchRow,
} from "./store.ts";

export interface BatchContext {
  readonly runtime: EventRuntime;
  readonly runs: ResearchRuns;
  readonly logger: Logger;
}

/** Started items whose run is still going (the brief names the run and it is `running`). */
async function goingIds(workspace: ScopedRepository, items: readonly BatchItem[]) {
  const started = items.filter((item) => item.state === "started");
  const briefs = await briefsFor(
    workspace,
    started.map((item) => item.companyId),
  );
  const running = new Set(
    briefs.filter((brief) => brief.status === "running").map((brief) => brief.runId),
  );
  return started.filter((item) => item.runId !== null && running.has(item.runId));
}

type Clocked = Pick<BatchContext, "runtime" | "logger">;

const startedOf = ({ items }: BatchRow) => items.filter((item) => item.state === "started").length;

function endEvent(context: Clocked, row: BatchRow) {
  const started = startedOf(row);
  return createEvent(
    getEvent("research.batch_finished", 1),
    {
      workspaceId: row.workspaceId as Id<"ws">,
      subject: `persona:${row.personaId}`,
      actor: row.requestedBy,
      correlationId: row.correlationId,
      payload: {
        batchId: row.id,
        personaId: row.personaId,
        personaVersion: row.personaVersion,
        outcome: row.status === "stopped" ? "stopped" : "finished",
        reason: row.stopReason,
        started: row.startedBefore + started,
        skipped: row.skippedBefore + row.items.length - started,
      },
    },
    { newId: context.runtime.newId, now: context.runtime.now },
  );
}

/** Ends a running batch as finished, or stopped with `reason`; answers whether this call ended it. */
export async function endBatch(
  context: Clocked,
  workspaceId: Id<"ws">,
  batchId: string,
  reason: BatchStopReason | null,
): Promise<boolean> {
  const { runtime, logger } = context;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const ended = { now: false };
  const row = await changeBatch(workspace, batchId, (batch) => {
    ended.now = batch.status === "running";
    if (!ended.now) return null;
    return {
      status: reason === null ? "finished" : "stopped",
      stopReason: reason,
      finishedAt: runtime.now(),
      items: batch.items.map((item) =>
        item.state === "queued" ? { ...item, state: "skipped", reason } : item,
      ),
    };
  });
  if (!ended.now || row === null) return false;
  // The event follows the guarded change (only the writer that ended the batch emits it).
  await commitAndDispatch(runtime, workspace.unitOfWork(), [endEvent(context, row)], logger);
  logger.info("research batch ended", { batchId, reason });
  return true;
}

/** Skips one claimed company with `reason`. */
async function skip(workspace: ScopedRepository, batchId: string, item: BatchItem, reason: string) {
  await changeBatch(workspace, batchId, (batch) => ({
    items: withItem(batch.items, item.companyId, { state: "skipped", runId: null, reason }),
  }));
}

type Claim =
  { kind: "claimed"; batch: BatchRow; item: BatchItem } | { kind: "wait" } | { kind: "done" };

/** Claims the next queued company when there is room; `done` once nothing is queued or going. */
async function claimNext(
  context: BatchContext,
  workspaceId: Id<"ws">,
  batchId: string,
): Promise<Claim> {
  const workspace = context.runtime.db.forWorkspace(workspaceId);
  for (;;) {
    const read = await batchById(workspace, batchId);
    if (read?.status !== "running") return { kind: "wait" };
    const going = await goingIds(workspace, read.items);
    const next = read.items.find((item) => item.state === "queued");
    if (next === undefined) return going.length === 0 ? { kind: "done" } : { kind: "wait" };
    if (going.length >= RESEARCH_BATCH_CONCURRENCY) return { kind: "wait" };
    const item: BatchItem = { ...next, state: "started", runId: context.runtime.newId("cor") };
    const written = await writeIfUnchanged(workspace, read, {
      items: withItem(read.items, next.companyId, item),
    });
    if (written !== null) return { kind: "claimed", batch: written, item };
  }
}

/** Whether the company may still be researched: it exists, is not archived and not on the do-not-contact list. */
async function stillAllowed(workspace: ScopedRepository, companyId: string) {
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, companyId),
    limit: 1,
  });
  if (company === undefined) return "not_found";
  if (company.archivedAt !== null) return "archived";
  const blocked = await doNotContactLists.blocked(workspace, [company.domain]);
  return blocked.has(company.domain) ? "do_not_contact" : null;
}

const SKIPPED_BY_CODE: Readonly<Record<string, string>> = {
  [RESEARCH_ERRORS.alreadyRunning.code]: "running",
  [RESEARCH_ERRORS.companyNotFound.code]: "not_found",
};

/** Starts the claimed company's run; answers a reason to stop the batch, or null. */
async function startClaimed(
  context: BatchContext,
  batch: BatchRow,
  item: BatchItem,
): Promise<BatchStopReason | null> {
  const workspace = context.runtime.db.forWorkspace(batch.workspaceId as Id<"ws">);
  const refused = await stillAllowed(workspace, item.companyId);
  if (refused !== null) {
    await skip(workspace, batch.id, item, refused);
    return null;
  }
  try {
    await startResearch(context, {
      workspaceId: batch.workspaceId as Id<"ws">,
      companyId: item.companyId as Id<"co">,
      personaId: batch.personaId as Id<"prs">,
      personaVersion: batch.personaVersion,
      actor: batch.requestedBy,
      correlationId: batch.correlationId,
      runId: item.runId as Id<"cor">,
    });
    return null;
  } catch (error) {
    if (!isAppError(error)) throw error;
    if (error.code === RESEARCH_ERRORS.workspaceInactive.code) return "workspace_archived";
    if (error.code === RESEARCH_ERRORS.personaNotFound.code) return "persona_gone";
    // A Workflow that did not start ended its run as failed (`not_started`); the item shows it.
    if (error.code === RESEARCH_ERRORS.notStarted.code) return null;
    const reason = SKIPPED_BY_CODE[error.code];
    if (reason === undefined) throw error;
    context.logger.warn("research batch company skipped", { code: error.code });
    await skip(workspace, batch.id, item, reason);
    return null;
  }
}

/** Gives a batch that goes on its next companies; false when it does not, or none is left. */
async function refill(workspace: ScopedRepository, batchId: string): Promise<boolean> {
  const batch = await batchById(workspace, batchId);
  const last = batch?.items.at(-1);
  if (batch?.status !== "running" || !batch.untilDone || last === undefined) return false;
  const items = await waitingItems(
    workspace,
    batch.personaId,
    batch.personaVersion,
    last.companyId,
  );
  if (items.length === 0) return false;
  const started = startedOf(batch);
  // Another run that ended at the same moment may have done so already: the revision says.
  await writeIfUnchanged(workspace, batch, {
    items,
    startedBefore: batch.startedBefore + started,
    skippedBefore: batch.skippedBefore + batch.items.length - started,
  });
  return true;
}

/** Starts queued companies while there is room, and ends the batch once it is done. */
export async function advanceBatch(
  context: BatchContext,
  workspaceId: Id<"ws">,
  batchId: string,
): Promise<void> {
  if (!(await isWorkspaceActive(context.runtime.db, workspaceId))) {
    await endBatch(context, workspaceId, batchId, "workspace_archived");
    return;
  }
  for (;;) {
    const claim = await claimNext(context, workspaceId, batchId);
    if (claim.kind === "wait") return;
    if (claim.kind === "done") {
      if (await refill(context.runtime.db.forWorkspace(workspaceId), batchId)) continue;
      await endBatch(context, workspaceId, batchId, null);
      return;
    }
    const stop = await startClaimed(context, claim.batch, claim.item);
    if (stop !== null) {
      await skip(context.runtime.db.forWorkspace(workspaceId), batchId, claim.item, stop);
      await endBatch(context, workspaceId, batchId, stop);
      return;
    }
  }
}
