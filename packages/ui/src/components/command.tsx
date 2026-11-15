/**
 * Command (the design system's CommandPalette and Combobox list), ported
 * from shadcn/ui on cmdk and restyled to ce-command
 * (design/system/components/CommandPalette).
 */
import { Command as CommandPrimitive } from "cmdk";
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog.tsx";

export function Command({ className, ...props }: ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive data-slot="command" className={cn("ce-command", className)} {...props} />
  );
}

export interface CommandDialogProps extends ComponentProps<typeof Dialog> {
  /** Read by assistive technology: "Search and run actions". */
  title: string;
  description: string;
  children: ReactNode;
}

/** The palette as a modal dialog, opened with Ctrl K or Cmd K by the app. */
export function CommandDialog({ title, description, children, ...props }: CommandDialogProps) {
  return (
    <Dialog {...props}>
      <DialogContent className="ce-ui-command-dialog">
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <Command>{children}</Command>
      </DialogContent>
    </Dialog>
  );
}

export function CommandInput({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div className="ce-command__input" data-slot="command-input-wrapper">
      <Icon name="search" />
      <CommandPrimitive.Input data-slot="command-input" className={className} {...props} />
    </div>
  );
}

export function CommandList({ className, ...props }: ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn("ce-ui-command-list", className)}
      {...props}
    />
  );
}

export function CommandEmpty({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn("ce-combobox__empty", className)}
      {...props}
    />
  );
}

export function CommandGroup({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn("ce-command__group", className)}
      {...props}
    />
  );
}

export function CommandSeparator({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("ce-menu__sep", className)}
      {...props}
    />
  );
}

export function CommandItem({ className, ...props }: ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn("ce-command__item", className)}
      {...props}
    />
  );
}

/** A keyboard shortcut shown at the end of an item. */
export function CommandShortcut({ className, ...props }: ComponentProps<"kbd">) {
  return <kbd data-slot="command-shortcut" className={cn("ce-kbd", className)} {...props} />;
}
