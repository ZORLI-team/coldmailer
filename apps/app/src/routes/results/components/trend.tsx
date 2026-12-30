/**
 * The period day by day (CR-206): emails sent beside the replies they
 * brought. Two charts, since the two counts are of different sizes. A reply
 * counts on the day of the person's first email, as everywhere in Results.
 * A period longer than RESULTS_PERIOD_DAYS_LONG is drawn by week (CR-259).
 */
import { ColumnChart } from "@ce/ui/views";
import { byWeek, dayColumns } from "../../../components/trend/day-columns.ts";
import type { Results } from "../queries.ts";
import { countOf } from "./format.ts";
import { rsw } from "./messages.ts";

export function Trend({ days }: { days: Results["byDay"] }) {
  const week = byWeek(days);
  const sent = rsw(week ? "results.trend.sentWeek" : "results.trend.sent");
  const replies = rsw(week ? "results.trend.repliesWeek" : "results.trend.replies");
  const column = rsw(week ? "results.trend.week" : "results.trend.day");
  return (
    <div className="ce-results__pair">
      <div className="ce-results__panel ce-results__section">
        <h3 className="ui-label">{sent}</h3>
        <ColumnChart
          label={sent}
          columnsLabel={column}
          series={[{ name: rsw("results.trend.sentSeries"), tone: "muted" }]}
          columns={dayColumns(days, (day) => [day.sent])}
          format={countOf}
        />
      </div>
      <div className="ce-results__panel ce-results__section">
        <h3 className="ui-label">{replies}</h3>
        <ColumnChart
          label={replies}
          columnsLabel={column}
          series={[
            { name: rsw("results.trend.positiveSeries"), tone: "strong" },
            { name: rsw("results.trend.otherSeries"), tone: "medium" },
          ]}
          columns={dayColumns(days, (day) => [day.positive, day.replied - day.positive])}
          format={countOf}
        />
      </div>
    </div>
  );
}
