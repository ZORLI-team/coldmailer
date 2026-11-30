/**
 * Pagination under a table, ported from the admin-dashboard's data-table and
 * restyled to ce-pagination (design/system/components/Pagination): where you
 * are, then Previous and Next.
 */
import type { RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { Table } from "./features.ts";
import { Button } from "../button.tsx";

export interface DataTablePaginationLabels {
  /** Names the landmark, for example "Pages". */
  region: string;
  previous: ReactNode;
  next: ReactNode;
  /** "51 to 100 of 214". */
  status: (first: number, last: number, total: number) => ReactNode;
}

export interface DataTablePaginationProps<TData extends RowData> {
  table: Table<TData>;
  labels: DataTablePaginationLabels;
}

export function DataTablePagination<TData extends RowData>({
  table,
  labels,
}: DataTablePaginationProps<TData>) {
  const { pageIndex, pageSize } = table.store.state.pagination;
  const total = table.getFilteredRowModel().rows.length;
  const first = total === 0 ? 0 : pageIndex * pageSize + 1;
  const last = Math.min(total, (pageIndex + 1) * pageSize);
  return (
    <nav className="ce-pagination" aria-label={labels.region}>
      <span className="ce-pagination__status" aria-live="polite">
        {labels.status(first, last, total)}
      </span>
      <Button
        size="sm"
        disabled={!table.getCanPreviousPage()}
        onClick={() => {
          table.previousPage();
        }}
      >
        {labels.previous}
      </Button>
      <Button
        size="sm"
        disabled={!table.getCanNextPage()}
        onClick={() => {
          table.nextPage();
        }}
      >
        {labels.next}
      </Button>
    </nav>
  );
}
