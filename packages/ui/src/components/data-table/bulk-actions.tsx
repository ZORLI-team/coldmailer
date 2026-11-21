/**
 * The bulk bar (ce-bulkbar), ported from the admin-dashboard's data-table
 * bulk actions: the selected count, then actions, destructive ones last.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export interface DataTableBulkActionsProps extends ComponentProps<"div"> {
  /** "3 selected". */
  count: ReactNode;
  /** Names the toolbar, for example "Bulk actions". */
  label: string;
}

export function DataTableBulkActions({
  count,
  label,
  className,
  children,
  ...props
}: DataTableBulkActionsProps) {
  return (
    <div
      data-slot="data-table-bulk-actions"
      role="toolbar"
      aria-label={label}
      className={cn("ce-bulkbar", className)}
      {...props}
    >
      <span className="ce-bulkbar__count" aria-live="polite">
        {count}
      </span>
      {children}
    </div>
  );
}

/** One action in the bulk bar. */
export function DataTableBulkAction({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn("ce-bulkbar__action", className)} {...props} />;
}
