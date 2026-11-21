/**
 * Table, ported from shadcn/ui and restyled to ce-table
 * (design/system/components/DataTable): rows compared across columns, in a
 * bordered box that scrolls sideways on narrow screens.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div data-slot="table-container" className="ce-table-wrap">
      <table data-slot="table" className={cn("ce-table", className)} {...props} />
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

export function TableHead({ scope = "col", ...props }: ComponentProps<"th">) {
  return <th data-slot="table-head" scope={scope} {...props} />;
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
