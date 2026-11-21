/**
 * Feedback into persona proposals (T-052 step 3), registered in
 * `src/events/handlers/index.ts` for `calibration.marked` and
 * `angle.rejected`: the persona's proposals are worked out again from all
 * its marks and rejections against its current version, in the handler's
 * own batch (idempotent through `processed_events`, CL-EVENT-03). A
 * persona that is gone has nothing to propose.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import type { ScopedQuery, ScopedRepository } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import { findPersona, versionOf } from "../../personas/store.ts";
import { contentOf, factsOf } from "./apply.ts";
import { proposeChanges } from "./propose.ts";
import { feedbackFor, proposalsOf, syncProposalQueries } from "./store.ts";

export const PROPOSAL_HANDLERS = Object.freeze({
  fromMarks: "review.proposals_from_marks",
  fromRejections: "review.proposals_from_rejections",
});

const payloadSchema = z.object({ personaId: idSchema("prs") });

/** The queries that bring the persona's proposals up to date with its feedback. */
export async function refreshedProposals(
  workspace: ScopedRepository,
  personaId: string,
): Promise<ScopedQuery<unknown>[]> {
  const persona = await findPersona(workspace, personaId);
  if (persona === null) return [];
  const version = await versionOf(workspace, personaId, persona.version);
  if (version === null) return [];
  const [feedback, existing] = await Promise.all([
    feedbackFor(workspace, personaId),
    proposalsOf(workspace, personaId),
  ]);
  const found = proposeChanges(factsOf(contentOf(version)), feedback);
  return syncProposalQueries(workspace, personaId, persona.version, existing, found);
}

function proposer(name: string, source: string): EventHandler {
  return Object.freeze({
    name,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { personaId } = parseWith(payloadSchema, event.payload, { source });
      const queries = await refreshedProposals(context.repository, personaId);
      for (const query of queries) context.add(query);
      context.logger.info("persona proposals refreshed", { personaId, changes: queries.length });
    },
  } satisfies EventHandler);
}

export function proposalsFromMarks(): EventHandler {
  return proposer(PROPOSAL_HANDLERS.fromMarks, "calibration.marked payload");
}

export function proposalsFromRejections(): EventHandler {
  return proposer(PROPOSAL_HANDLERS.fromRejections, "angle.rejected payload");
}
