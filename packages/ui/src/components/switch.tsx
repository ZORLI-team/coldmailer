/**
 * Switch, from shadcn/ui on Radix Switch, restyled to ce-switch
 * (design/system/components/Switch). Only for a setting that applies at once;
 * the label says what is on ("Track opens").
 */
import * as SwitchPrimitive from "@radix-ui/react-switch";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface SwitchProps extends ComponentProps<typeof SwitchPrimitive.Root> {
  label: ReactNode;
}

export function Switch({ label, className, ...props }: SwitchProps) {
  return (
    <label className={cn("ce-switch", className)}>
      <SwitchPrimitive.Root data-slot="switch" className="ce-ui-switch" {...props}>
        <SwitchPrimitive.Thumb className="ce-ui-switch__thumb" />
      </SwitchPrimitive.Root>
      <span>{label}</span>
    </label>
  );
}
