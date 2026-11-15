/**
 * Handler metrics in Analytics Engine (AC-F006-3): one data point per handler
 * run with the event type, handler, outcome and duration, plus how long the
 * event waited between being committed and handled. The dataset is the
 * `METRICS` binding of apps/api/wrangler.jsonc.
 *
 * Point layout, for queries in the Analytics Engine SQL API:
 * - index1: the event type (the sampling key);
 * - blob1..blob5: type, handler, outcome, workspace id (`instance` for
 *   instance-wide events), error code (empty when none);
 * - double1: duration in milliseconds; double2: lag in milliseconds; double3:
 *   the delivery attempt; double4: the event version.
 *
 * Writing a point never fails a handler run: a dataset that throws is logged.
 */
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";

/** What became of one handler run (`HandlerOutcome` kinds, plus `failed` when the runtime threw). */
export type HandlerRunOutcome =
  "processed" | "skipped" | "followed_up" | "dead_lettered" | "retry" | "failed";

export interface HandlerRunPoint {
  type: string;
  version: number;
  handler: string;
  outcome: HandlerRunOutcome;
  workspaceId: string | null;
  durationMs: number;
  lagMs: number;
  attempts: number;
  errorCode?: string | undefined;
}

export interface HandlerMetrics {
  handlerRun(point: HandlerRunPoint, logger: Logger): void;
}

/** The workspace blob of instance-wide events. */
export const INSTANCE_SCOPE = "instance";

/** The Analytics Engine data point of one handler run. */
export function handlerRunDataPoint(point: HandlerRunPoint): AnalyticsEngineDataPoint {
  return {
    indexes: [point.type],
    blobs: [
      point.type,
      point.handler,
      point.outcome,
      point.workspaceId ?? INSTANCE_SCOPE,
      point.errorCode ?? "",
    ],
    doubles: [
      Math.max(point.durationMs, 0),
      Math.max(point.lagMs, 0),
      point.attempts,
      point.version,
    ],
  };
}

/** Metrics written to an Analytics Engine dataset. */
export function analyticsMetrics(dataset: Pick<AnalyticsEngineDataset, "writeDataPoint">) {
  return Object.freeze({
    handlerRun(point: HandlerRunPoint, logger: Logger) {
      try {
        dataset.writeDataPoint(handlerRunDataPoint(point));
      } catch (error) {
        const { code, kind } = toAppError(error);
        logger.warn("handler metric not written", { code, kind, handler: point.handler });
      }
    },
  }) satisfies HandlerMetrics;
}
