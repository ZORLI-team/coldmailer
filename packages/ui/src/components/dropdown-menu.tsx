/**
 * DropdownMenu (the design system's Menu), ported from shadcn/ui on Radix
 * DropdownMenu and restyled to ce-menu (design/system/components/Menu).
 * Destructive items go last.
 */
import * as MenuPrimitive from "@radix-ui/react-dropdown-menu";
import type { ComponentProps } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

/**
 * Non-modal by default: the page stays readable to assistive technology
 * (Radix's modal mode hides it with aria-hidden while focus stays in the menu).
 */
export function DropdownMenu({
  modal = false,
  ...props
}: ComponentProps<typeof MenuPrimitive.Root>) {
  return <MenuPrimitive.Root modal={modal} {...props} />;
}
export const DropdownMenuTrigger = MenuPrimitive.Trigger;
export const DropdownMenuGroup = MenuPrimitive.Group;
export const DropdownMenuRadioGroup = MenuPrimitive.RadioGroup;

export function DropdownMenuContent({
  className,
  sideOffset = 4,
  ...props
}: ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        className={cn("ce-menu ce-ui-popover", className)}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}

export interface DropdownMenuItemProps extends ComponentProps<typeof MenuPrimitive.Item> {
  danger?: boolean;
}

export function DropdownMenuItem({ danger = false, className, ...props }: DropdownMenuItemProps) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      className={cn("ce-menu__item", danger && "ce-menu__item--danger", className)}
      {...props}
    />
  );
}

export function DropdownMenuCheckboxItem({
  className,
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.CheckboxItem>) {
  return (
    <MenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn("ce-menu__item", className)}
      {...props}
    >
      <span className="ce-ui-menu-indicator">
        <MenuPrimitive.ItemIndicator>
          <Icon name="done" />
        </MenuPrimitive.ItemIndicator>
      </span>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn("ce-menu__item", className)}
      {...props}
    >
      <span className="ce-ui-menu-indicator">
        <MenuPrimitive.ItemIndicator>
          <Icon name="done" />
        </MenuPrimitive.ItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Label>) {
  return (
    <MenuPrimitive.Label
      data-slot="dropdown-menu-label"
      className={cn("ce-command__heading", className)}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("ce-menu__sep", className)}
      {...props}
    />
  );
}

/** A shortcut or count at the end of an item. */
export function DropdownMenuHint({ className, ...props }: ComponentProps<"span">) {
  return (
    <span data-slot="dropdown-menu-hint" className={cn("ce-menu__hint", className)} {...props} />
  );
}
