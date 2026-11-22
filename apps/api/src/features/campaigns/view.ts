/**
 * How campaigns are answered (F-042): the campaign with the names of its
 * offer, persona and sequence, its pool, A/B subject lines, footer, the
 * model profiles saved for it (Settings: models, level `campaign`) and,
 * for one campaign, its launch checks.
 */
import type { Id } from "@ce/core/ids";
import {
  and,
  eq,
  inJsonList,
  modelProfiles,
  offers,
  personas,
  sequences,
  type Database,
} from "@ce/db";
import type { LaunchCheck } from "./checks.ts";
import { poolOf, type CampaignRow } from "./store.ts";

/** The names of the offers, personas and sequences these campaigns name. */
export async function namesFor(db: Database, workspaceId: Id<"ws">, rows: readonly CampaignRow[]) {
  const workspace = db.forWorkspace(workspaceId);
  const ids = (pick: (row: CampaignRow) => string | null) =>
    [...new Set(rows.map(pick))].filter((id): id is string => id !== null);
  const [offerRows, personaRows, sequenceRows] = await db.batch([
    workspace.select(offers, {
      where: inJsonList(
        offers.id,
        ids((row) => row.offerId),
      ),
    }),
    workspace.select(personas, {
      where: inJsonList(
        personas.id,
        ids((row) => row.personaId),
      ),
    }),
    workspace.select(sequences, {
      where: inJsonList(
        sequences.id,
        ids((row) => row.sequenceId),
      ),
    }),
  ]);
  return {
    offers: new Map(offerRows.map((row) => [row.id, row.name])),
    personas: new Map(personaRows.map((row) => [row.id, row.name])),
    sequences: new Map(sequenceRows.map((row) => [row.id, row])),
  };
}

export type CampaignNames = Awaited<ReturnType<typeof namesFor>>;

export function campaignSummary(row: CampaignRow, names: CampaignNames) {
  const sequence = names.sequences.get(row.sequenceId);
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    offer:
      row.offerId === null
        ? null
        : { id: row.offerId, name: names.offers.get(row.offerId) ?? null },
    persona: {
      id: row.personaId,
      name: names.personas.get(row.personaId) ?? null,
      version: row.personaVersion,
    },
    sequence: {
      id: row.sequenceId,
      name: sequence?.name ?? null,
      version: sequence?.version ?? null,
    },
    launchedAt: row.launchedAt,
    pausedAt: row.pausedAt,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** One campaign in full: the summary, its pool, subjects, footer, models and checks. */
export async function campaignView(
  db: Database,
  workspaceId: Id<"ws">,
  row: CampaignRow,
  checks: readonly LaunchCheck[],
) {
  const names = await namesFor(db, workspaceId, [row]);
  const [pool, models] = await Promise.all([
    poolOf(db, workspaceId, row.id),
    db.forWorkspace(workspaceId).select(modelProfiles, {
      where: and(eq(modelProfiles.level, "campaign"), eq(modelProfiles.scopeId, row.id)),
    }),
  ]);
  return {
    ...campaignSummary(row, names),
    mailboxIds: pool.map((entry) => entry.mailboxId),
    subjects: row.subjects,
    footer: row.footer,
    models: models.map((model) => ({
      task: model.task,
      provider: model.provider,
      model: model.model,
    })),
    checks: checks.map((each) => ({
      key: each.key,
      mailboxId: each.mailboxId,
      ok: each.ok,
      problem: each.problem,
      slots: [...each.slots],
    })),
    ready: checks.every((each) => each.ok),
  };
}
