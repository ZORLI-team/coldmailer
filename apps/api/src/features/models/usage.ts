/**
 * Usage records and spend (AC-F026-3): every call, answered or failed, adds
 * a `model_usage` row (tokens, latency, profile, prompt version, estimated
 * cost) and its cost to the workspace's month in `model_spend`. The month's
 * spend is the sum of its few task rows. A spend row is changed only if no
 * other call changed it since it was read (its call count is the guard),
 * tried up to MODEL_SPEND_WRITE_ATTEMPTS times.
 */
import { MODEL_SPEND_WRITE_ATTEMPTS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { spendPeriodOf, type ModelTask, type ModelTokens } from "@ce/core/models";
import { and, eq, modelSpend, modelUsage, type ModelUsageOutcome, type Row } from "@ce/db";
import type { ModelsContext } from "./context.ts";
import type { Resolved } from "./resolve.ts";

export interface UsageEntry {
  readonly workspaceId: Id<"ws">;
  readonly task: ModelTask;
  readonly resolved: Resolved;
  readonly tokens: ModelTokens;
  readonly latencyMs: number;
  readonly costMicros: number;
  readonly promptVersion: string;
  readonly outcome: ModelUsageOutcome;
  readonly errorCode: string | null;
  readonly actor: string | null;
  readonly correlationId: string;
}

export type SpendRow = Row<typeof modelSpend>;

/** The workspace's spend rows of the month `time` falls in, one per task. */
export async function spendRowsOf(
  context: ModelsContext,
  workspaceId: Id<"ws">,
  time: number,
): Promise<SpendRow[]> {
  return await context.runtime.db
    .forWorkspace(workspaceId)
    .select(modelSpend, { where: eq(modelSpend.period, spendPeriodOf(time)) });
}

export function totalCostMicros(rows: readonly SpendRow[]): number {
  return rows.reduce((sum, row) => sum + row.costMicros, 0);
}

async function addSpend(context: ModelsContext, entry: UsageEntry, period: string) {
  const { db } = context.runtime;
  const repository = db.forWorkspace(entry.workspaceId);
  const slot = and(eq(modelSpend.period, period), eq(modelSpend.task, entry.task));
  for (let attempt = 0; attempt < MODEL_SPEND_WRITE_ATTEMPTS; attempt += 1) {
    const [row] = await repository.select(modelSpend, { where: slot });
    try {
      if (row === undefined) {
        await db.batch([
          repository.insert(modelSpend, {
            period,
            task: entry.task,
            calls: 1,
            inputTokens: entry.tokens.input,
            outputTokens: entry.tokens.output,
            costMicros: entry.costMicros,
          }),
        ]);
        return;
      }
      const changes = {
        calls: row.calls + 1,
        inputTokens: row.inputTokens + entry.tokens.input,
        outputTokens: row.outputTokens + entry.tokens.output,
        costMicros: row.costMicros + entry.costMicros,
      };
      const [changed] = await db.batch([
        repository.update(modelSpend, changes, and(slot, eq(modelSpend.calls, row.calls))),
      ]);
      if (changed.length > 0) return;
    } catch (error) {
      if (!(error instanceof AppError && error.code === CORE_ERRORS.conflict.code)) throw error;
    }
  }
  context.logger.warn("models.spend_not_added", { task: entry.task });
}

/** Records one call and adds it to the month's spend. */
export async function recordUsage(context: ModelsContext, entry: UsageEntry): Promise<void> {
  const { db, now } = context.runtime;
  const { profile, level, slot } = entry.resolved;
  await db.batch([
    db.forWorkspace(entry.workspaceId).insert(modelUsage, {
      task: entry.task,
      level,
      slot,
      provider: profile.provider,
      model: profile.model,
      keySource: profile.keySource,
      inputTokens: entry.tokens.input,
      outputTokens: entry.tokens.output,
      latencyMs: entry.latencyMs,
      costMicros: entry.costMicros,
      promptVersion: entry.promptVersion,
      outcome: entry.outcome,
      errorCode: entry.errorCode,
      actor: entry.actor,
      correlationId: entry.correlationId,
    }),
  ]);
  await addSpend(context, entry, spendPeriodOf(now()));
}
