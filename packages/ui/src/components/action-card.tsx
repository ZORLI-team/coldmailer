/**
 * ActionCard: a next step drawn as a card, its title and one line on what
 * it does; the whole card is the target (CR-120: the setup wizard's "What
 * next" and the wizards' other ways to answer were each drawn by hand). A
 * button, or with `asChild` the look for a link (a router link or an `<a>`)
 * given as the only child. `primary` marks the one card most people pick.
 * Lay several out with ActionCardGrid.
 */
import { Slot, Slottable } from "@radix-ui/react-slot";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface ActionCardProps extends Omit<ComponentProps<"button">, "title"> {
  title: ReactNode;
  /** One line: what it opens or does. */
  detail?: ReactNode;
  /** The card most people pick: filled with the accent. */
  primary?: boolean;
  asChild?: boolean;
}

export function ActionCard({
  title,
  detail,
  primary = false,
  asChild = false,
  className,
  children,
  ...props
}: ActionCardProps) {
  const content = (
    <>
      <span className="ce-action-card__title">{title}</span>{" "}
      {detail === undefined ? null : <span className="ce-action-card__detail">{detail}</span>}
    </>
  );
  const common = {
    "data-slot": "action-card",
    "data-primary": primary ? "true" : undefined,
    className: cn("ce-action-card", className),
  };
  if (asChild)
    return (
      <Slot {...common} {...props}>
        <Slottable>{children}</Slottable>
        {content}
      </Slot>
    );
  return (
    <button type="button" {...common} {...props}>
      {content}
    </button>
  );
}

/** Action cards side by side, as many as fit; one under another on a phone. */
export function ActionCardGrid({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul data-slot="action-card-grid" className={cn("ce-action-cards", className)} {...props} />
  );
}
