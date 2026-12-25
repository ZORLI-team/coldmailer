/**
 * The demo's fit scores (T-049): each agency of the running example scored
 * once for the demo persona by its research run, with the example's fit
 * score against the persona's threshold and a one-line reason from its
 * summary. Rewritten on every seed.
 */
import { FIT_REASON_MAX_CHARACTERS, FIT_THRESHOLD_DEFAULT } from "@ce/core/constants";
import { fitScores, inArray } from "@ce/db";
import { demoResearchRunId } from "./research-writer.ts";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

/** Rows per insert, so no statement binds more values than D1 allows (D1_BOUND_PARAMETERS_MAX). */
const ROWS_PER_INSERT = 5;

/** The first sentence of a summary, as the reason a score gives. */
export function demoFitReason(summary: string): string {
  const [first = summary] = summary.split(/(?<=\.)\s/);
  return first.slice(0, FIT_REASON_MAX_CHARACTERS);
}

export const fitWriter: DemoWriter = {
  name: "fit",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const rows = data.companies.map((company, index) => ({
      companyId: company.id,
      personaId: data.persona.id,
      personaVersion: data.persona.version,
      runId: demoResearchRunId(index),
      status: company.fit >= FIT_THRESHOLD_DEFAULT ? ("accepted" as const) : ("rejected" as const),
      source: "answers" as const,
      score: company.fit,
      threshold: FIT_THRESHOLD_DEFAULT,
      rule: null,
      reason: demoFitReason(company.summary),
      model: null,
      provider: null,
      promptVersion: null,
      scoredAt: Math.max(...company.evidence.map((item) => Date.parse(item.savedAt))),
      movedBackBy: null,
      movedBackAt: null,
    }));
    context.uow.add(
      workspace.delete(
        fitScores,
        inArray(
          fitScores.companyId,
          rows.map((row) => row.companyId),
        ),
      ),
    );
    for (let at = 0; at < rows.length; at += ROWS_PER_INSERT)
      context.uow.add(workspace.insert(fitScores, rows.slice(at, at + ROWS_PER_INSERT)));
    return rows.length;
  },
};
