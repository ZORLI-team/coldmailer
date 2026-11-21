/**
 * Applying or dismissing a proposed persona change (AC-F041-2). Applying
 * saves the persona's next version with that one change through
 * `savePersonaVersion` (so a person approves every version, as the persona
 * agent's drafts are), closes the proposal and works the open ones out
 * again against the new version. A proposal the persona already follows is
 * closed as applied and answered 409.
 */
import { AppError } from "@ce/core/errors";
import { and, eq, personaProposals, type Database } from "@ce/db";
import { z } from "zod";
import { personaDefinition, savePersonaVersion } from "../../personas/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { REVIEW_ERRORS } from "../errors.ts";
import { applyChange, contentOf } from "./apply.ts";
import { refreshedProposals } from "./handler.ts";
import { PROPOSAL_KINDS, type ProposalChange } from "./propose.ts";
import { decideProposalQuery, type ProposalRow } from "./store.ts";

const changeSchema = z.object({
  kind: z.enum(PROPOSAL_KINDS),
  value: z.union([z.string(), z.number()]),
});

export interface DecideInput {
  readonly personaId: string;
  readonly key: string;
  readonly now: number;
}

async function openProposal(db: Database, member: PersonaViewer, input: DecideInput) {
  const definition = await personaDefinition(db, member, input.personaId);
  const workspace = db.forWorkspace(member.workspaceId);
  const [row] = await workspace.select(personaProposals, {
    where: and(
      eq(personaProposals.personaId, input.personaId),
      eq(personaProposals.key, input.key),
      eq(personaProposals.status, "open"),
    ),
    limit: 1,
  });
  if (row === undefined) throw new AppError(REVIEW_ERRORS.proposalNotFound);
  return { definition, workspace, row };
}

export function changeOf(row: Pick<ProposalRow, "change">): ProposalChange | null {
  const parsed = changeSchema.safeParse(row.change);
  return parsed.success ? parsed.data : null;
}

export async function dismissProposal(db: Database, member: PersonaViewer, input: DecideInput) {
  const { workspace } = await openProposal(db, member, input);
  await db.batch([
    decideProposalQuery(workspace, input.personaId, input.key, {
      status: "dismissed",
      by: member.userId,
      at: input.now,
    }),
  ]);
}

/** Saves the persona's next version with the change; answers the new version number. */
export async function applyProposal(
  db: Database,
  member: PersonaViewer,
  input: DecideInput,
): Promise<number> {
  const { definition, workspace, row } = await openProposal(db, member, input);
  const change = changeOf(row);
  const next = change === null ? null : applyChange(contentOf(definition.content), change);
  const close = decideProposalQuery(workspace, input.personaId, input.key, {
    status: "applied",
    by: member.userId,
    at: input.now,
  });
  if (next === null) {
    await db.batch([close]);
    throw new AppError(REVIEW_ERRORS.proposalStale);
  }
  const saved = await savePersonaVersion(db, member, input.personaId, {
    content: next,
    basedOn: definition.persona.version,
  });
  await db.batch([close]);
  const refreshed = await refreshedProposals(workspace, input.personaId);
  if (refreshed.length > 0) await db.batch(refreshed);
  return saved.persona.version;
}
