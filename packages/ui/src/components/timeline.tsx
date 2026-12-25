/**
 * Timeline (CR-206): who gets what on which day, one row each, as a Gantt
 * chart (design/system/components/Timeline). A line runs from a row's first
 * mark to its last and each mark is numbered. It is a table, so the days and
 * the names stay in view while it scrolls and a screen reader reads each
 * mark in words.
 */
import type { ReactNode } from "react";

export interface TimelineDay {
  readonly key: string;
  /** Such as "Mon". */
  readonly weekday: string;
  /** Such as "28 Dec". */
  readonly label: string;
  readonly today?: boolean;
  readonly weekend?: boolean;
}

/** `done`: a full mark. `next`: outlined. `later`: dashed. `held`: in the caution colour. */
export type TimelineState = "done" | "next" | "later" | "held";

export interface TimelineMark {
  /** Which day, counted from the first shown; it may lie outside them. */
  readonly day: number;
  readonly state: TimelineState;
  /** What stands in the mark: a number or one letter. */
  readonly text: string;
  /** The mark in words, such as "Email 2, planned for 28 Dec, 9:42". */
  readonly label: string;
}

export interface TimelineRow {
  readonly key: string;
  readonly name: ReactNode;
  readonly detail?: ReactNode;
  readonly marks: readonly TimelineMark[];
}

export interface TimelineGroup {
  readonly key: string;
  readonly name: ReactNode;
  readonly rows: readonly TimelineRow[];
}

export interface TimelineProps {
  /** Says what the timeline shows. */
  label: string;
  /** Heads the names, such as "Person". */
  rowsLabel: string;
  todayLabel: string;
  days: readonly TimelineDay[];
  groups: readonly TimelineGroup[];
}

/** The part of a row's line in one day's cell. */
function lineIn(day: number, marks: readonly TimelineMark[]): string | undefined {
  const at = marks.map((mark) => mark.day);
  const first = Math.min(...at);
  const last = Math.max(...at);
  if (first === last || day < first || day > last) return undefined;
  if (day === first) return "start";
  return day === last ? "end" : "through";
}

export function TimelineMarkShape({ state, text }: Pick<TimelineMark, "state" | "text">) {
  return (
    <span aria-hidden="true" className="ce-timeline__mark" data-state={state}>
      {text}
    </span>
  );
}

function Row({ row, days }: { row: TimelineRow; days: readonly TimelineDay[] }) {
  return (
    <tr>
      <th scope="row">
        <span className="ce-table__primary">{row.name}</span>
        {row.detail === undefined ? null : (
          <span className="ce-table__secondary">{row.detail}</span>
        )}
      </th>
      {days.map((day, at) => {
        const marks = row.marks.filter((mark) => mark.day === at);
        return (
          <td
            key={day.key}
            data-line={lineIn(at, row.marks)}
            data-today={day.today === true ? "" : undefined}
            data-weekend={day.weekend === true ? "" : undefined}
          >
            {marks.map((mark) => (
              <span key={mark.label} className="ce-timeline__at" title={mark.label}>
                <TimelineMarkShape state={mark.state} text={mark.text} />
                <span className="ce-sr-only">{mark.label}</span>
              </span>
            ))}
          </td>
        );
      })}
    </tr>
  );
}

export function Timeline({ label, rowsLabel, todayLabel, days, groups }: TimelineProps) {
  return (
    // The region scrolls, so a keyboard must be able to reach it.
    <div className="ce-timeline" role="region" aria-label={label} tabIndex={0}>
      <table>
        <caption className="ce-sr-only">{label}</caption>
        <thead>
          <tr>
            <th scope="col">{rowsLabel}</th>
            {days.map((day) => (
              <th
                key={day.key}
                scope="col"
                data-today={day.today === true ? "" : undefined}
                data-weekend={day.weekend === true ? "" : undefined}
              >
                <span>{day.today === true ? todayLabel : day.weekday}</span> {day.label}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.key}>
            <tr className="ce-timeline__group">
              <th scope="rowgroup" colSpan={days.length + 1}>
                <span>{group.name}</span>
              </th>
            </tr>
            {group.rows.map((row) => (
              <Row key={row.key} row={row} days={days} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
