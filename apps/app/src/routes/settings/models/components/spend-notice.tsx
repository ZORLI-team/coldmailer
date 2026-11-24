/**
 * This month's AI spend against the workspace's cap (AC-F026-3): estimated
 * from every call's tokens; admins are told from AI_SPEND_ALERT_RATIO of the
 * cap, and calls stop at the cap.
 */
import { AI_SPEND_ALERT_RATIO } from "@ce/core/constants";
import { Notice } from "@ce/ui";
import { mow } from "./messages.ts";
import type { ModelsOverview } from "../queries.ts";

const MICRO_USD_PER_USD = 1_000_000;
const PERCENT = 100;

function dollars(micros: number): string {
  return (micros / MICRO_USD_PER_USD).toFixed(2);
}

export function SpendNotice({ usage }: { usage: ModelsOverview["usage"] }) {
  const spent = dollars(usage.spentMicros);
  if (usage.capMicros === null)
    return <Notice role="status">{mow("models.spend.noCap", { spent })}</Notice>;
  const values = {
    spent,
    cap: dollars(usage.capMicros),
    percent: Math.round((usage.ratio ?? 0) * PERCENT),
    alert: Math.round(AI_SPEND_ALERT_RATIO * PERCENT),
  };
  if (usage.reached)
    return (
      <Notice tone="caution" role="status" title={mow("models.spend.reachedTitle")}>
        {mow("models.spend.reached", values)}
      </Notice>
    );
  return (
    <Notice
      tone={usage.alert ? "caution" : undefined}
      role="status"
      title={mow("models.spend.title", values)}
    >
      {mow("models.spend.text", values)}
    </Notice>
  );
}
