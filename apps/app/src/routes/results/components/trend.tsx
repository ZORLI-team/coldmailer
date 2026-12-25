/**
 * The period day by day (CR-206): emails sent beside the replies they
 * brought. Two charts, since the two counts are of different sizes. A reply
 * counts on the day of the person's first email, as everywhere in Results.
 */
import { ColumnChart } from "@ce/ui/views";
import { dayColumns } from "../../../components/trend/day-columns.ts";
import type { Results } from "../queries.ts";
import { countOf } from "./format.ts";
import { rsw } from "./messages.ts";

export function Trend({ days }: { days: Results["byDay"] }) {
  return (
    <div className="ce-results__pair">
      <div className="ce-results__panel ce-results__section">
        <h3 className="ui-label">{rsw("results.trend.sent")}</h3>
        <ColumnChart
          label={rsw("results.trend.sent")}
          columnsLabel={rsw("results.trend.day")}
          series={[{ name: rsw("results.trend.sentSeries"), tone: "muted" }]}
          columns={dayColumns(days, (day) => [day.sent])}
          format={countOf}
        />
      </div>
      <div className="ce-results__panel ce-results__section">
        <h3 className="ui-label">{rsw("results.trend.replies")}</h3>
        <ColumnChart
          label={rsw("results.trend.replies")}
          columnsLabel={rsw("results.trend.day")}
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
