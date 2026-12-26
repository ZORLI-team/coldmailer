/**
 * Table, ported from shadcn/ui and restyled to ce-table
 * (design/system/components/DataTable): rows compared across columns, in a
 * bordered box. On a phone each row shows as label and value pairs, the
 * labels taken from the column headers, so no column is cut off (CR-123,
 * UI-1); `stack={false}` keeps the columns and scrolls sideways instead.
 */
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";

/**
 * Copies each column's header text to its cells as `data-label`, so on a
 * phone a row can show as label and value pairs (CR-123, UI-1).
 */
function labelCells(table: HTMLTableElement): void {
  const headers = [...table.querySelectorAll("thead tr:last-child th")].map((header) =>
    header.textContent.trim(),
  );
  for (const row of table.querySelectorAll("tbody tr")) {
    [...row.children].forEach((cell, at) => {
      const label = headers[at] ?? "";
      if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
    });
  }
}

export interface TableProps extends ComponentProps<"table"> {
  /** On a phone, each row as label and value pairs (the default); false keeps columns and scrolls. */
  stack?: boolean;
  /** Under the last row, scrolling with the rows: the way to the next page (CR-237). */
  end?: ReactNode;
}

export function Table({ className, stack = true, end, ...props }: TableProps) {
  const ref = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const table = ref.current;
    if (table === null || !stack) return undefined;
    labelCells(table);
    const observer = new MutationObserver(() => {
      labelCells(table);
    });
    observer.observe(table, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
    };
  }, [stack]);
  return (
    <div data-slot="table-container" className="ce-table-wrap">
      <table
        ref={ref}
        data-slot="table"
        data-stack={stack ? "" : undefined}
        className={cn("ce-table", className)}
        {...props}
      />
      {end}
    </div>
  );
}

export function TableHeader(props: ComponentProps<"thead">) {
  return <thead data-slot="table-header" {...props} />;
}

export function TableBody(props: ComponentProps<"tbody">) {
  return <tbody data-slot="table-body" {...props} />;
}

export function TableRow(props: ComponentProps<"tr">) {
  return <tr data-slot="table-row" {...props} />;
}

/** A column's name. One with only `aria-label` (an actions column) keeps the name as hidden text, so the header is not empty. */
export function TableHead({
  scope = "col",
  "aria-label": label,
  children,
  ...props
}: ComponentProps<"th">) {
  if (children !== undefined || label === undefined) {
    return (
      <th data-slot="table-head" scope={scope} aria-label={label} {...props}>
        {children}
      </th>
    );
  }
  return (
    <th data-slot="table-head" scope={scope} {...props}>
      <span className="sr-only">{label}</span>
    </th>
  );
}

export function TableCell(props: ComponentProps<"td">) {
  return <td data-slot="table-cell" {...props} />;
}

export function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  return <caption data-slot="table-caption" className={cn("sr-only", className)} {...props} />;
}

/** A name over its detail in one cell. */
export function TableStack({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return (
    <>
      <span className="ce-table__primary">{primary}</span>
      {secondary === undefined ? null : <span className="ce-table__secondary">{secondary}</span>}
    </>
  );
}

export interface MeterProps {
  value: number;
  max: number;
  /** Names what is measured, for example "Sent today". */
  label: string;
}

/** Progress against a cap, always beside the numbers ("18 of 30"). */
export function Meter({ value, max, label }: MeterProps) {
  const percent = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="ce-meter"
    >
      <span className="ce-meter__fill" style={{ width: `${percent}%` }} />
    </span>
  );
}
