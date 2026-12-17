/**
 * Spinner: an action someone started is still running
 * (design/system/components/Spinner). Use it through Button's `busy` prop;
 * content that is loading uses Skeleton. On its own, pass `label` so screen
 * readers hear what is happening.
 */
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

export interface SpinnerProps extends ComponentProps<"span"> {
  /** A text alternative, for a spinner that is not inside a busy button. */
  label?: string;
}

export function Spinner({ label, className, ...props }: SpinnerProps) {
  if (label === undefined) {
    return (
      <span
        data-slot="spinner"
        aria-hidden="true"
        className={cn("ce-spinner", className)}
        {...props}
      />
    );
  }
  return (
    <span data-slot="spinner" role="status" {...props}>
      <span aria-hidden="true" className={cn("ce-spinner", className)} />
      <span className="ce-sr-only">{label}</span>
    </span>
  );
}
