/**
 * Where a campaign's contacts are (CR-153): how many wait for their first
 * email, how many each email reached last, and how many are paused, replied,
 * finished or stopped: all of them, counted by the server (CR-204).
 */
import { formatCount } from "../../../lib/format.ts";
import { BarList, type ChartTone } from "@ce/ui/views";
import type { Schemas } from "@ce/client";
import { useContactCounts, type Campaign } from "../queries.ts";
import { lw } from "./messages.ts";

interface Place {
  readonly label: string;
  readonly count: number;
  readonly tone: ChartTone;
}

type Counts = Schemas.CampaignContactCounts["items"];

/** The rows with someone in them, in the order a contact goes through them. */
export function whereContactsAre(counts: Counts, replied = 0): Place[] {
  const all = (status: Counts[number]["status"]) =>
    counts.filter((each) => each.status === status).reduce((sum, { count }) => sum + count, 0);
  const active = counts
    .filter(({ status }) => status === "active")
    .sort((one, other) => one.stepsSent - other.stepsSent);
  return [
    ...active.map(({ stepsSent, count }) => ({
      label: stepsSent === 0 ? lw("where.first") : lw("where.step", { step: stepsSent }),
      count,
      tone: stepsSent === 0 ? ("waiting" as const) : ("accent" as const),
    })),
    { label: lw("where.paused"), count: all("paused"), tone: "caution" as const },
    { label: lw("where.completed"), count: all("completed"), tone: "neutral" as const },
    // An answer stops the emails too, and is the good end of a sequence (CR-226).
    { label: lw("where.replied"), count: replied, tone: "positive" as const },
    { label: lw("where.stopped"), count: all("stopped") - replied, tone: "critical" as const },
  ].filter((row) => row.count > 0);
}

export function CampaignWhere({ campaign }: { campaign: Campaign }) {
  const { items = [], replied } = useContactCounts(campaign.id).data ?? {};
  if (items.length === 0) return null;
  return (
    <section className="ce-campaign-progress" aria-labelledby="campaign-where">
      <h2 id="campaign-where" className="ui-heading">
        {lw("where.heading")}
      </h2>
      <BarList
        label={lw("where.heading")}
        items={whereContactsAre(items, replied).map(({ label, count, tone }) => ({
          key: label,
          name: label,
          value: count,
          text: formatCount(count),
          tone,
        }))}
      />
    </section>
  );
}
