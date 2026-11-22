/**
 * Estimated cost and spend caps (AC-F026-3). Costs are kept in micro-dollars
 * (millionths of a US dollar) as whole numbers: with prices per million
 * tokens, a token costs exactly its price in micro-dollars. Spend is counted
 * per calendar month (UTC).
 */
import { AI_SPEND_ALERT_RATIO } from "../constants/index.ts";
import type { ModelPricing, ModelTokens } from "./provider.ts";

export const MICRO_USD_PER_USD = 1_000_000;

/** The estimated cost of one call; no pricing means no estimate (0). */
export function estimateCostMicros(tokens: ModelTokens, pricing: ModelPricing | null): number {
  if (pricing === null) return 0;
  return Math.round(
    tokens.input * pricing.inputUsdPerMillion + tokens.output * pricing.outputUsdPerMillion,
  );
}

/** The spend period of a time: its UTC month as `YYYY-MM`. */
export function spendPeriodOf(time: number): string {
  return new Date(time).toISOString().slice(0, "YYYY-MM".length);
}

export interface SpendStatus {
  readonly spentMicros: number;
  /** The cap in micro-dollars, or null without a cap. */
  readonly capMicros: number | null;
  /** Spent as a share of the cap, or null without a cap. */
  readonly ratio: number | null;
  /** At or past `alertRatio` of the cap: admins are told. */
  readonly alert: boolean;
  /** At or past the cap: no further call is made this month. */
  readonly reached: boolean;
}

export function spendStatus(
  spentMicros: number,
  capUsd: number | null,
  alertRatio: number = AI_SPEND_ALERT_RATIO,
): SpendStatus {
  if (capUsd === null)
    return { spentMicros, capMicros: null, ratio: null, alert: false, reached: false };
  const capMicros = Math.round(capUsd * MICRO_USD_PER_USD);
  const ratio = capMicros === 0 ? 1 : spentMicros / capMicros;
  return { spentMicros, capMicros, ratio, alert: ratio >= alertRatio, reached: ratio >= 1 };
}
