/** The results' days as the columns of a chart (CR-206), for every screen that draws them. */
import type { Schemas } from "@ce/client";
import type { ChartColumn } from "@ce/ui/views";
import { formatDay } from "../../lib/format.ts";

export type ResultDay = Schemas.Results["byDay"][number];

const TICKS = 5;

/** One column a day; about five of them are named, today always. */
export function dayColumns(
  days: readonly ResultDay[],
  valuesOf: (day: ResultDay) => readonly number[],
): ChartColumn[] {
  const every = Math.max(1, Math.ceil(days.length / TICKS));
  return days.map((day, at) => {
    // Noon, so the day reads the same in every time zone near it.
    const label = formatDay(`${day.day}T12:00:00`);
    const named = (days.length - 1 - at) % every === 0;
    return { key: day.day, label, tick: named ? label : undefined, values: valuesOf(day) };
  });
}
