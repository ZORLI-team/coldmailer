/** The fit row as the API answers it: the model, provider and prompt stay inside. */
import { FIT_RULES, type FitRule } from "@ce/core/fit";
import type { FitRow } from "../store.ts";

const isRule = (rule: string | null): rule is FitRule =>
  rule !== null && (FIT_RULES as readonly string[]).includes(rule);

export function fitView(row: FitRow) {
  return {
    companyId: row.companyId,
    personaId: row.personaId,
    personaVersion: row.personaVersion,
    runId: row.runId,
    status: row.status,
    source: row.source,
    score: row.score,
    threshold: row.threshold,
    rule: isRule(row.rule) ? row.rule : null,
    reason: row.reason,
    scoredAt: row.scoredAt,
    movedBackBy: row.movedBackBy,
    movedBackAt: row.movedBackAt,
  };
}
