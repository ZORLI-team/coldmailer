/**
 * Skeleton: the shape of content while it loads (design/system/components/Skeleton).
 * Size it with token utilities to match the real content; the container sets aria-busy.
 */
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

export function Skeleton({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("ce-skeleton", className)}
      {...props}
    />
  );
}
