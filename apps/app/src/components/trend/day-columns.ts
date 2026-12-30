/** The results' days as the columns of a chart (CR-206), for every screen that draws them. */
import type { Schemas } from "@ce/client";
import { RESULTS_PERIOD_DAYS_LONG } from "@ce/core/constants";
import type { ChartColumn } from "@ce/ui/views";
import { formatDay } from "../../lib/format.ts";

export type ResultDay = Schemas.Results["byDay"][number];

const TICKS = 5;
const WEEK = 7;

/** Whether a period is drawn by week, since a column a day would be too thin to read (CR-259). */
export const byWeek = (days: readonly ResultDay[]) => days.length > RESULTS_PERIOD_DAYS_LONG;

/** Weeks named by their first day, the last one ending today; the first may be shorter. */
function weeksOf(days: readonly ResultDay[]): ResultDay[] {
  const weeks: ResultDay[] = [];
  for (let end = days.length; end > 0; end -= WEEK) {
    const week = days.slice(Math.max(0, end - WEEK), end);
    const [first] = week;
    if (first === undefined) break;
    const sum = (count: (day: ResultDay) => number) =>
      week.reduce((total, day) => total + count(day), 0);
    weeks.unshift({
      day: first.day,
      sent: sum((day) => day.sent),
      replied: sum((day) => day.replied),
      positive: sum((day) => day.positive),
    });
  }
  return weeks;
}

/** One column a day, or a week in a long period; about five of them are named, the last always. */
export function dayColumns(
  period: readonly ResultDay[],
  valuesOf: (day: ResultDay) => readonly number[],
): ChartColumn[] {
  const days = byWeek(period) ? weeksOf(period) : period;
  const every = Math.max(1, Math.ceil(days.length / TICKS));
  return days.map((day, at) => {
    // Noon, so the day reads the same in every time zone near it.
    const label = formatDay(`${day.day}T12:00:00`);
    const named = (days.length - 1 - at) % every === 0;
    return { key: day.day, label, tick: named ? label : undefined, values: valuesOf(day) };
  });
}
