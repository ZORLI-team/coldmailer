/**
 * NavItem: one destination in the left navigation, with its icon, label and
 * the work waiting there (design/system/components/NavItem). Pass a router
 * link as the only child with `asChild`; it receives the item's look.
 */
import { Slot, Slottable } from "@radix-ui/react-slot";
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

export interface NavItemProps extends ComponentProps<"a"> {
  icon: IconName;
  label: ReactNode;
  /** Work waiting there; left off when zero. */
  count?: number;
  current?: boolean;
  asChild?: boolean;
}

export function NavItem({
  icon,
  label,
  count,
  current = false,
  asChild = false,
  className,
  children,
  ...props
}: NavItemProps) {
  const Comp = asChild ? Slot : "a";
  return (
    <Comp
      data-slot="nav-item"
      className={cn("ce-nav-item", className)}
      aria-current={current ? "page" : undefined}
      {...props}
    >
      {asChild ? <Slottable>{children}</Slottable> : null}
      <Icon name={icon} />
      <span className="ce-nav-item__label">{label}</span>
      {count === undefined || count === 0 ? null : (
        <>
          {" "}
          <span className="ce-nav-item__count">{count}</span>
        </>
      )}
    </Comp>
  );
}

export interface NavProps extends ComponentProps<"nav"> {
  label: string;
}

/** The navigation landmark around nav items. */
export function Nav({ label, className, children, ...props }: NavProps) {
  return (
    <nav aria-label={label} {...props}>
      <div className={cn("ce-nav", className)}>{children}</div>
    </nav>
  );
}
