/**
 * The TanStack Table v9 features DataTable registers (CR-134): sorting with
 * the built-in sort functions v8 chose automatically, row selection, column
 * visibility and pagination. The types below name the table, its columns and
 * rows with these features, so callers write `ColumnDef<TData>` as before.
 */
import {
  columnVisibilityFeature,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  type CellData,
  type Column as TanstackColumn,
  type ColumnDef as TanstackColumnDef,
  type Row as TanstackRow,
  type RowData,
  type Table as TanstackTable,
} from "@tanstack/react-table";

export const dataTableFeatures = tableFeatures({
  columnVisibilityFeature,
  rowSelectionFeature,
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    text: sortFn_text,
    datetime: sortFn_datetime,
    basic: sortFn_basic,
  },
});

export type DataTableFeatures = typeof dataTableFeatures;
export type ColumnDef<
  TData extends RowData,
  TValue extends CellData = CellData,
> = TanstackColumnDef<DataTableFeatures, TData, TValue>;
export type Column<TData extends RowData, TValue = unknown> = TanstackColumn<
  DataTableFeatures,
  TData,
  TValue
>;
export type Row<TData extends RowData> = TanstackRow<DataTableFeatures, TData>;
export type Table<TData extends RowData> = TanstackTable<DataTableFeatures, TData>;
