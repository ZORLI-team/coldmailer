/**
 * How campaigns are answered (F-042): the campaign with the names of its
 * offer, persona and sequence, its pool, A/B subject lines, footer and,
 * for one campaign, its launch checks.
 */
import type { Id } from "@ce/core/ids";
import { inJsonList, offers, personas, sequences, type Database } from "@ce/db";
import { campaignEnded } from "../sequences/campaign-end.ts";
import type { SequenceRow } from "../sequences/store.ts";
import type { LaunchCheck } from "./checks.ts";
import { poolOf, type CampaignRow } from "./store.ts";

/** The names of the offers, personas and sequences these campaigns name. */
export async function namesFor(db: Database, workspaceId: Id<"ws">, rows: readonly CampaignRow[]) {
  if (rows.length === 0)
    return {
      offers: new Map<string, string>(),
      personas: new Map<string, string>(),
      sequences: new Map<string, SequenceRow>(),
    };
  const workspace = db.forWorkspace(workspaceId);
  // A row read in part has only the ids of the fields asked for.
  const ids = (pick: (row: CampaignRow) => string | null) =>
    [...new Set(rows.map(pick))].filter((id) => typeof id === "string");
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

export function campaignSummary(row: CampaignRow, names: CampaignNames, now: number) {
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
    endsOn: row.endsOn,
    ended: campaignEnded(row, now),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** One campaign in full: the summary, its pool, subjects, footer and checks. */
export async function campaignView(
  db: Database,
  workspaceId: Id<"ws">,
  row: CampaignRow,
  checks: readonly LaunchCheck[],
  now: number,
) {
  const names = await namesFor(db, workspaceId, [row]);
  const pool = await poolOf(db, workspaceId, row.id);
  return {
    ...campaignSummary(row, names, now),
    mailboxIds: pool.map((entry) => entry.mailboxId),
    subjects: row.subjects,
    footer: row.footer,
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
