/**
 * `company.scored` (F-038), made as the catalog defines it: subject
 * `company:<id>`, the persona version and run, where the company landed
 * and who decided; never the reason, which stays in the fit row.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id, IdFactory } from "@ce/core/ids";
import type { FitRow } from "./store.ts";

export interface FitEventContext {
  readonly newId: IdFactory;
  readonly now: () => number;
  readonly actor: string | null;
  readonly correlationId: string;
}

export function companyScored(
  context: FitEventContext,
  workspaceId: Id<"ws">,
  row: Pick<
    FitRow,
    "companyId" | "personaId" | "personaVersion" | "score" | "threshold" | "rule" | "source"
  > & { readonly status: "accepted" | "rejected"; readonly runId: string | null },
): EventInput {
  return createEvent(
    getEvent("company.scored", 1),
    {
      workspaceId,
      subject: `company:${row.companyId}`,
      actor: context.actor,
      correlationId: context.correlationId,
      causationId: null,
      payload: {
        companyId: row.companyId,
        personaId: row.personaId,
        personaVersion: row.personaVersion,
        runId: row.runId,
        status: row.status,
        source: row.source,
        score: row.score,
        threshold: row.threshold,
        rule: row.rule,
      },
    },
    { newId: context.newId, now: context.now },
  );
}
