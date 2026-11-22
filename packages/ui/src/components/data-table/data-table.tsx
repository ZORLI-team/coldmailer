/**
 * DataTable: the admin-dashboard's TanStack Table setup restyled to ce-table
 * (design/system/components/DataTable): sortable headers (one column at a
 * time), row selection with a bulk bar in place of the toolbar, a column
 * picker, pagination, and loading and empty states.
 */
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type Row,
  type RowSelectionState,
  type SortingState,
  type Table as TanstackTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { useState, type ReactNode } from "react";
import { Checkbox } from "../checkbox.tsx";
import { Skeleton } from "../skeleton.tsx";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../table.tsx";
import { ariaSortOf } from "./column-header.tsx";
import { DataTablePagination, type DataTablePaginationLabels } from "./pagination.tsx";

export interface DataTableLabels {
  /** Names the table for assistive technology. */
  caption: string;
  selectAll: string;
  selectRow: (rowId: string) => string;
  pagination: DataTablePaginationLabels;
}

export interface DataTableProps<TData> {
  columns: ColumnDef<TData>[];
  data: TData[];
  getRowId: (row: TData) => string;
  labels: DataTableLabels;
  pageSize: number;
  /** Adds the checkbox column and the bulk bar. */
  selectable?: boolean;
  /** Search, FilterPills and the column picker, shown while nothing is selected. */
  toolbar?: (table: TanstackTable<TData>) => ReactNode;
  /** The bulk bar, shown in place of the toolbar while rows are selected. */
  bulkActions?: (rows: Row<TData>[], table: TanstackTable<TData>) => ReactNode;
  /** Skeleton rows while the first page loads. */
  loading?: boolean;
  /** An EmptyState when there are no rows. */
  empty?: ReactNode;
}

const SKELETON_ROWS = 3;

function selectionColumn<TData>(labels: DataTableLabels): ColumnDef<TData> {
  return {
    id: "select",
    enableSorting: false,
    enableHiding: false,
    header: ({ table }) => (
      <Checkbox
        aria-label={labels.selectAll}
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() ? "indeterminate" : false)
        }
        onCheckedChange={(value) => {
          table.toggleAllPageRowsSelected(value === true);
        }}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        aria-label={labels.selectRow(row.id)}
        checked={row.getIsSelected()}
        onCheckedChange={(value) => {
          row.toggleSelected(value === true);
        }}
      />
    ),
  };
}

export function DataTable<TData>({
  columns,
  data,
  getRowId,
  labels,
  pageSize,
  selectable = false,
  toolbar,
  bulkActions,
  loading = false,
  empty,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const table = useReactTable({
    data,
    columns: selectable ? [selectionColumn<TData>(labels), ...columns] : columns,
    getRowId,
    state: { sorting, rowSelection, columnVisibility },
    initialState: { pagination: { pageIndex: 0, pageSize } },
    enableMultiSort: false,
    enableRowSelection: selectable,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });
  const selected = table.getSelectedRowModel().rows;
  const bar = selected.length > 0 && bulkActions ? bulkActions(selected, table) : toolbar?.(table);
  const rows = table.getRowModel().rows;
  const columnCount = table.getVisibleLeafColumns().length;

  if (!loading && data.length === 0 && empty !== undefined) return <>{empty}</>;
  return (
    <div data-slot="data-table" className="ce-ui-data-table" aria-busy={loading}>
      {bar}
      <Table>
        <TableCaption>{labels.caption}</TableCaption>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  aria-sort={ariaSortOf(header.column)}
                  className={header.column.id === "select" ? "ce-table__check" : undefined}
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: SKELETON_ROWS }, (_, index) => (
                <TableRow key={index}>
                  <TableCell colSpan={columnCount}>
                    <Skeleton className="ce-ui-skeleton-line" />
                  </TableCell>
                </TableRow>
              ))
            : rows.map((row) => (
                <TableRow key={row.id} aria-selected={selectable ? row.getIsSelected() : undefined}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cell.column.id === "select" ? "ce-table__check" : undefined}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
        </TableBody>
      </Table>
      <DataTablePagination table={table} labels={labels.pagination} />
    </div>
  );
}
