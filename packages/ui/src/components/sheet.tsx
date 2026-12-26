/**
 * Sheet (the design system's Drawer), ported from shadcn/ui on Radix Dialog:
 * a side panel from the right for context, quick edits and one row's details
 * (design/system/components/Drawer). Full width below 480px.
 */
import * as SheetPrimitive from "@radix-ui/react-dialog";
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";
import { useReturnFocus } from "../lib/return-focus.ts";
import { Button } from "./button.tsx";
import { DialogOverlay } from "./dialog.tsx";

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

export interface SheetContentProps extends Omit<
  ComponentProps<typeof SheetPrimitive.Content>,
  "title"
> {
  title: ReactNode;
  /** The close button's accessible name, for example "Close". */
  closeLabel: string;
  /** Actions in the foot, right-aligned. */
  footer?: ReactNode;
  /** A description for assistive technology, when the body does not give one. */
  description?: ReactNode;
}

export function SheetContent({
  title,
  closeLabel,
  footer,
  description,
  className,
  children,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: SheetContentProps) {
  const focus = useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus });
  return (
    <SheetPrimitive.Portal>
      <DialogOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn("ce-drawer ce-ui-sheet", className)}
        {...(description === undefined ? { "aria-describedby": undefined } : {})}
        {...focus}
        {...props}
      >
        <div className="ce-drawer__head">
          <SheetPrimitive.Title className="ce-drawer__title">{title}</SheetPrimitive.Title>
          <SheetPrimitive.Close asChild>
            <Button variant="quiet" size="sm" aria-label={closeLabel}>
              <Icon name="close" />
            </Button>
          </SheetPrimitive.Close>
        </div>
        {description === undefined ? null : (
          <SheetPrimitive.Description className="sr-only">{description}</SheetPrimitive.Description>
        )}
        <div className="ce-drawer__body">{children}</div>
        {footer === undefined ? null : <div className="ce-drawer__foot">{footer}</div>}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}
