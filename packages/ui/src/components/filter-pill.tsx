/**
 * FilterPill: narrows a list to one view and shows its count
 * (design/system/components/FilterPill). Pressed state is aria-pressed.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface FilterPillProps extends Omit<ComponentProps<"button">, "children"> {
  pressed: boolean;
  children: ReactNode;
  /** Items in the view; left off when zero or unknown. */
  count?: number;
}

export function FilterPill({ pressed, count, className, children, ...props }: FilterPillProps) {
  return (
    <button
      type="button"
      data-slot="filter-pill"
      aria-pressed={pressed}
      className={cn("ce-pill", className)}
      {...props}
    >
      {children}
      {count === undefined || count === 0 ? null : (
        <>
          {" "}
          <span>{count}</span>
        </>
      )}
    </button>
  );
}

export function FilterPillRow({ className, ...props }: ComponentProps<"div">) {
  return <div role="group" className={cn("ce-pill-row", className)} {...props} />;
}
