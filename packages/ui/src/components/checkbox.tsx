/**
 * Checkbox, ported from shadcn/ui on Radix Checkbox and restyled to the
 * design system's ce-check (design/system/components/Switch). Use it inside
 * forms saved later; a setting that applies at once uses Switch.
 */
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn("ce-ui-checkbox", className)}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="ce-ui-checkbox__mark">
        {/* Some but not all: a dash, so it never reads as checked. */}
        {props.checked === "indeterminate" ? (
          <span className="ce-ui-checkbox__dash" />
        ) : (
          <Icon name="done" />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export interface CheckboxFieldProps extends ComponentProps<typeof CheckboxPrimitive.Root> {
  label: ReactNode;
}

/** A checkbox with its visible label; the whole label is the target. */
export function CheckboxField({ label, className, ...props }: CheckboxFieldProps) {
  return (
    <label className={cn("ce-check", className)}>
      <Checkbox {...props} />
      <span>{label}</span>
    </label>
  );
}
