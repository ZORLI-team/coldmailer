/**
 * The column picker, ported from the admin-dashboard's data-table: a Menu of
 * checkboxes, one per column that can be hidden.
 */
import type { RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { Table } from "./features.ts";
import { Icon } from "../../icons/index.ts";
import { Button } from "../button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../dropdown-menu.tsx";

export interface DataTableViewOptionsProps<TData extends RowData> {
  table: Table<TData>;
  /** The button's label, for example "Columns". */
  label: ReactNode;
  /** A column's name in the menu. */
  columnLabel: (columnId: string) => ReactNode;
}

export function DataTableViewOptions<TData extends RowData>({
  table,
  label,
  columnLabel,
}: DataTableViewOptionsProps<TData>) {
  const columns = table.getAllColumns().filter((column) => column.getCanHide());
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm">
          {label}
          <Icon name="openMenu" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {columns.map((column) => (
          <DropdownMenuCheckboxItem
            key={column.id}
            checked={column.getIsVisible()}
            onCheckedChange={(value) => {
              column.toggleVisibility(value);
            }}
            onSelect={(event) => {
              event.preventDefault();
            }}
          >
            {columnLabel(column.id)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
