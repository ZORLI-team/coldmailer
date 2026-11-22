/** StatusChip: one to three words naming a state; colour only sorts (design/system/components/StatusChip). */
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

export const statusChipVariants = cva("ce-chip", {
  variants: {
    tone: {
      neutral: "",
      positive: "ce-chip--positive",
      accent: "ce-chip--accent",
      waiting: "ce-chip--waiting",
      caution: "ce-chip--caution",
      critical: "ce-chip--critical",
    },
    quiet: { true: "ce-chip--quiet", false: "" },
  },
  defaultVariants: { tone: "neutral", quiet: false },
});

export type StatusChipProps = ComponentProps<"span"> & VariantProps<typeof statusChipVariants>;

export function StatusChip({ className, tone, quiet, ...props }: StatusChipProps) {
  return (
    <span
      data-slot="status-chip"
      className={cn(statusChipVariants({ tone, quiet }), className)}
      {...props}
    />
  );
}
