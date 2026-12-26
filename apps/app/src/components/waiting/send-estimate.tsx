/**
 * How long the first emails about to be approved would take (CR-203), said
 * before the person approves them. Nothing while it loads or when it fails:
 * it must never stand in the way of approving.
 */
import { useEstimateSending, type Schemas } from "@ce/client";
import { formatCount } from "../../lib/format.ts";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { momentForBoth } from "../time-zone/their-time.ts";
import { wtw } from "./messages.ts";

export interface SendEstimateProps {
  readonly campaignId: string;
  readonly count: number;
  readonly timeZone: string;
}

function words(count: number, estimate: Schemas.SendEstimate, timeZone: string): string {
  const { lastAt, sendingDays: days } = estimate;
  if (estimate.paused) return wtw("estimate.paused");
  if (lastAt === null) return wtw("estimate.none");
  const time = momentForBoth(lastAt, timeZone);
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
      {words(count, data, timeZone)}
    </p>
  );
}
