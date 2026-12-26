/**
 * A persona's research beyond calibration as its screen shows it (CR-121):
 * how many companies still wait for research for its current version (up
 * to RESEARCH_BATCH_MAX_COMPANIES, with whether there are more), and its
 * latest batch: each company with where it stands (queued, running,
 * researched, failed, skipped or replaced, with why) and the counts.
 */
import { RESEARCH_BATCH_MAX_COMPANIES } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { personaDefinition } from "../../personas/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import type { BriefRow } from "../store.ts";
import type { BatchStopReason, ItemOutcome } from "./outcomes.ts";
import {
  briefsFor,
  companiesOf,
  latestBatch,
  waitingCompanies,
  type BatchItem,
  type BatchRow,
} from "./store.ts";

function outcomeOf(
  batch: BatchRow,
  item: BatchItem,
  briefs: readonly BriefRow[],
): { outcome: ItemOutcome; reason: string | null } {
  if (item.state === "queued") return { outcome: "queued", reason: null };
  if (item.state === "skipped") return { outcome: "skipped", reason: item.reason };
  // Saved when the run ended (CR-179); the brief may name a later run by now.
  if (item.ended !== undefined) return item.ended;
  const brief = briefs.find((row) => row.runId === item.runId);
  if (brief === undefined) {
    if (batch.status === "running") return { outcome: "running", reason: null };
    // A batch from before CR-179: a brief of this persona started since took the run's place.
    const again = briefs.some(
      (row) => row.personaId === batch.personaId && row.startedAt >= batch.createdAt,
    );
    return again
      ? { outcome: "replaced", reason: null }
      : { outcome: "failed", reason: "not_started" };
  }
  if (brief.status === "running") return { outcome: "running", reason: null };
  if (brief.status === "waiting") return { outcome: "waiting", reason: null };
  if (brief.status === "completed") return { outcome: "researched", reason: null };
  if (brief.status === "thin") return { outcome: "researched", reason: brief.thinReason };
  return { outcome: "failed", reason: brief.failureReason };
}

export async function batchView(db: Database, workspaceId: Id<"ws">, batch: BatchRow) {
  const workspace = db.forWorkspace(workspaceId);
  const ids = batch.items.map((item) => item.companyId);
  const [rows, briefs] = await Promise.all([
    companiesOf(workspace, ids),
    briefsFor(workspace, ids),
  ]);
  const company = new Map(rows.map((row) => [row.id, row]));
  // Each item names its run; the company may have other personas' briefs too (CR-139).
  const counts: Record<ItemOutcome, number> = {
    queued: 0,
    running: 0,
    researched: 0,
    failed: 0,
    skipped: 0,
    replaced: 0,
    waiting: 0,
  };
  const items = batch.items.map((item) => {
    const found = company.get(item.companyId);
    const { outcome, reason } = outcomeOf(
      batch,
      item,
      briefs.filter((row) => row.companyId === item.companyId),
    );
    counts[outcome] += 1;
    return {
      companyId: item.companyId,
      name: found?.name ?? found?.domain ?? null,
      domain: found?.domain ?? null,
      outcome,
      reason,
    };
  });
  return {
    id: batch.id,
    personaVersion: batch.personaVersion,
    status: batch.status,
    stopReason: batch.stopReason as BatchStopReason | null,
    requestedAt: batch.createdAt,
    finishedAt: batch.finishedAt,
    untilDone: batch.untilDone,
    startedBefore: batch.startedBefore,
    skippedBefore: batch.skippedBefore,
    counts,
    items,
  };
}

export async function researchView(db: Database, member: PersonaViewer, personaId: string) {
  const definition = await personaDefinition(db, member, personaId);
  const version = definition.persona.version;
  const workspace = db.forWorkspace(member.workspaceId);
  const [waiting, batch] = await Promise.all([
    waitingCompanies(workspace, personaId, version, {
      limit: RESEARCH_BATCH_MAX_COMPANIES + 1,
    }),
    latestBatch(workspace, personaId),
  ]);
  return {
    personaId,
    personaVersion: version,
    waiting: Math.min(waiting.length, RESEARCH_BATCH_MAX_COMPANIES),
    waitingMore: waiting.length > RESEARCH_BATCH_MAX_COMPANIES,
    perRequest: RESEARCH_BATCH_MAX_COMPANIES,
    batch: batch === null ? null : await batchView(db, member.workspaceId, batch),
  };
}

export type ResearchView = Awaited<ReturnType<typeof researchView>>;
