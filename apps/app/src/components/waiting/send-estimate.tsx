/**
 * How long the first emails about to be approved would take (CR-203), said
 * before the person approves them. Nothing while it loads or when it fails:
 * it must never stand in the way of approving.
 */
import { useEstimateSending } from "@ce/client";
import { formatCount, formatMoment } from "../../lib/format.ts";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { wtw } from "./messages.ts";

export interface SendEstimateProps {
  readonly campaignId: string;
  readonly count: number;
  readonly timeZone: string;
}

function words(count: number, days: number, lastAt: number | null): string {
  if (lastAt === null) return wtw("estimate.none");
  const time = formatMoment(lastAt);
  if (count === 1) return wtw("estimate.one", { time });
  if (days === 1) return wtw("estimate.sameDay", { count: formatCount(count), time });
  return wtw("estimate.days", { count: formatCount(count), days: formatCount(days), time });
}

export function SendEstimate({ campaignId, count, timeZone }: SendEstimateProps) {
  const enabled = useWorkspaceChosen() && count > 0;
  const { data } = useEstimateSending({ query: { campaignId, count, timeZone } }, { enabled });
  if (data === undefined) return null;
  return (
    <p className="ui-small" role="status">
      {words(count, data.sendingDays, data.lastAt)}
    </p>
  );
}
