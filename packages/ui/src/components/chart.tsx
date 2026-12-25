/**
 * Charts (CR-206): columns over time, bars to compare and one bar shared out
 * among states, from plain HTML and the chart tokens
 * (design/system/components/Chart). Every series and bar is named in words,
 * so colour is never the only sign, and each chart holds its numbers as
 * text for a screen reader.
 */
import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";

/** Measures: `strong`, `medium`, `muted`. States: the StatusChip tones. */
export type ChartTone =
  | "strong"
  | "medium"
  | "muted"
  | "neutral"
  | "accent"
  | "positive"
  | "waiting"
  | "caution"
  | "critical";

const PERCENT = 100;

/** The small square that ties a name to its mark. */
export function ChartSwatch({ tone }: { tone: ChartTone }) {
  return <span aria-hidden="true" className="ce-chart-swatch" data-tone={tone} />;
}

export interface ChartBarProps {
  value: number;
  /** The value a full bar stands for. */
  max: number;
  tone?: ChartTone;
}

/** One bar on a track, always beside its value in words. */
export function ChartBar({ value, max, tone = "strong" }: ChartBarProps) {
  const width = max <= 0 || value <= 0 ? 0 : Math.max(1, (value / max) * PERCENT);
  return (
    <span className="ce-chart-bar" aria-hidden="true">
      <span data-tone={tone} style={{ width: `${width}%` }} />
    </span>
  );
}

export interface BarListItem {
  readonly key: string;
  readonly name: ReactNode;
  readonly value: number;
  /** The value in words, such as "21 (15.9%)"; it may be a link. */
  readonly text: ReactNode;
  readonly tone?: ChartTone;
}

/** Bars under one another on one scale: steps of a funnel, or things compared. */
export function BarList({ label, items }: { label: string; items: readonly BarListItem[] }) {
  const max = Math.max(0, ...items.map((item) => item.value));
  return (
    <ul className="ce-bar-list" aria-label={label}>
      {items.map((item) => (
        <li key={item.key}>
          <span className="ce-bar-list__name">{item.name}</span>
          <ChartBar value={item.value} max={max} tone={item.tone ?? "strong"} />
          <span className="ce-bar-list__value">{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

export interface ShareBarPart {
  readonly key: string;
  readonly count: number;
  readonly tone: ChartTone;
}

/** A whole shared out among its parts; name each part beside it with a ChartSwatch. */
export function ShareBar({ parts }: { parts: readonly ShareBarPart[] }) {
  return (
    <div className="ce-share-bar" aria-hidden="true">
      {parts
        .filter((part) => part.count > 0)
        .map((part) => (
          <span key={part.key} data-tone={part.tone} style={{ flexGrow: part.count }} />
        ))}
    </div>
  );
}

export interface ChartSeries {
  readonly name: string;
  readonly tone: ChartTone;
}

export interface ChartColumn {
  readonly key: string;
  /** The column in full, such as "28 Dec". */
  readonly label: string;
  /** What stands under it; leave most empty when there are many. */
  readonly tick?: string | undefined;
  /** One value for each series, stacked from the baseline up. */
  readonly values: readonly number[];
}

export interface ColumnChartProps {
  /** Says what the chart shows. */
  label: string;
  /** Names the column labels in the table a screen reader gets, such as "Day". */
  columnsLabel: string;
  series: readonly ChartSeries[];
  columns: readonly ChartColumn[];
  format: (value: number) => string;
  className?: string;
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** The round number at the top of the scale; half of it, the middle line, is a whole number too. */
export function scaleTop(highest: number): number {
  if (highest <= 2) return 2;
  if (highest <= 4) return 4;
  if (highest <= 10) return 10;
  const power = 10 ** Math.floor(Math.log10(highest));
  return [1, 2, 4, 5, 10].map((step) => step * power).find((top) => top >= highest) ?? highest;
}

function Column({
  column,
  series,
  top,
  format,
}: { column: ChartColumn; top: number } & Pick<ColumnChartProps, "series" | "format">) {
  return (
    <div className="ce-column-chart__column">
      <div className="ce-column-chart__stack">
        {column.values.map((value, at) =>
          value <= 0 ? null : (
            <span
              key={series[at]?.name}
              data-tone={series[at]?.tone}
              style={{ height: `${(value / top) * PERCENT}%` }}
            />
          ),
        )}
      </div>
      <span className="ce-column-chart__tick">{column.tick}</span>
      <span className="ce-column-chart__tip">
        <strong>{column.label}</strong>
        {series.map((each, at) => (
          <span key={each.name}>
            <ChartSwatch tone={each.tone} /> {each.name} {format(column.values[at] ?? 0)}
          </span>
        ))}
      </span>
    </div>
  );
}

/** Columns over time, one axis; a column names its values when pointed at. */
export function ColumnChart(props: ColumnChartProps) {
  const { label, columnsLabel, series, columns, format, className } = props;
  const top = scaleTop(Math.max(0, ...columns.map((column) => sum(column.values))));
  return (
    <figure className={cn("ce-column-chart", className)} aria-label={label}>
      <ul className="ce-column-chart__legend" aria-hidden="true">
        {series.map((each, at) => (
          <li key={each.name}>
            <ChartSwatch tone={each.tone} />
            {each.name}
            <strong>{format(sum(columns.map((column) => column.values[at] ?? 0)))}</strong>
          </li>
        ))}
      </ul>
      <div className="ce-column-chart__plot" aria-hidden="true">
        <div className="ce-column-chart__scale">
          <span>{format(top)}</span>
          <span>{format(top / 2)}</span>
          <span>0</span>
        </div>
        <div className="ce-column-chart__columns">
          {columns.map((column) => (
            <Column key={column.key} column={column} series={series} top={top} format={format} />
          ))}
        </div>
      </div>
      {/* A table keeps its own height, so what hides it is a box around it. */}
      <div className="ce-sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{columnsLabel}</th>
              {series.map((each) => (
                <th key={each.name} scope="col">
                  {each.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((column) => (
              <tr key={column.key}>
                <th scope="row">{column.label}</th>
                {series.map((each, at) => (
                  <td key={each.name}>{format(column.values[at] ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
