/**
 * Tooltip, ported from shadcn/ui on Radix Tooltip and restyled to ce-tooltip
 * (design/system/components/Tooltip): names an icon-only control or shows a
 * cut value in full; never holds what people need to act. Shown on hover and
 * focus after the design system's delay, hidden on Escape.
 */
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";
import { tooltipDelay } from "../tokens/values.gen.ts";

export function TooltipProvider({
  delayDuration = tooltipDelay,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />;
}

export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  sideOffset = 6,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn("ce-tooltip ce-ui-popover", className)}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}
