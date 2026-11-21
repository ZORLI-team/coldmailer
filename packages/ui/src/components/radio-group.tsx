/** RadioGroup, ported from shadcn/ui on Radix RadioGroup, in the ce-check style. */
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export function RadioGroup({
  className,
  ...props
}: ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn("ce-ui-radio-group", className)}
      {...props}
    />
  );
}

export interface RadioGroupItemProps extends ComponentProps<typeof RadioGroupPrimitive.Item> {
  label: ReactNode;
}

/** One choice with its visible label; the whole label is the target. */
export function RadioGroupItem({ label, className, ...props }: RadioGroupItemProps) {
  return (
    <label className={cn("ce-check", className)}>
      <RadioGroupPrimitive.Item data-slot="radio-group-item" className="ce-ui-radio" {...props}>
        <RadioGroupPrimitive.Indicator className="ce-ui-radio__dot" />
      </RadioGroupPrimitive.Item>
      <span>{label}</span>
    </label>
  );
}
