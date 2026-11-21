/**
 * A sortable column header, ported from the admin-dashboard's data-table and
 * restyled to ce-sort: one button that cycles the sort, with the order read
 * from the header's aria-sort.
 */
import type { Column } from "@tanstack/react-table";
import type { ReactNode } from "react";

export interface DataTableColumnHeaderProps<TData, TValue> {
  column: Column<TData, TValue>;
  title: ReactNode;
}

export function DataTableColumnHeader<TData, TValue>({
  column,
  title,
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort()) return <>{title}</>;
  const sorted = column.getIsSorted();
  return (
    <button
      type="button"
      className="ce-sort"
      onClick={() => {
        column.toggleSorting(sorted === "asc");
      }}
    >
      {title}
      {sorted === false ? null : <span aria-hidden="true">{sorted === "asc" ? "↑" : "↓"}</span>}
    </button>
  );
}

/** The aria-sort value of a column's header cell. */
export function ariaSortOf<TData, TValue>(
  column: Column<TData, TValue>,
): "ascending" | "descending" | "none" | undefined {
  if (!column.getCanSort()) return undefined;
  const sorted = column.getIsSorted();
  if (sorted === "asc") return "ascending";
  if (sorted === "desc") return "descending";
  return "none";
}
