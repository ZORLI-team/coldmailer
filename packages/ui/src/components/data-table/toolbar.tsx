/**
 * The table toolbar (ce-table-toolbar): search, FilterPills and the column
 * picker. While rows are selected, the bulk bar takes its place.
 */
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";

export function DataTableToolbar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="data-table-toolbar"
      role="toolbar"
      className={cn("ce-table-toolbar", className)}
      {...props}
    />
  );
}
