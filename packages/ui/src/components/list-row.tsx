/**
 * ListRow: one item in a scrolling list (a conversation, a prospect, a
 * company), never a card (design/system/components/ListRow). A row is a
 * button, or the child link with `asChild`.
 */
import { Slot, Slottable } from "@radix-ui/react-slot";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface ListRowProps extends Omit<ComponentProps<"button">, "title"> {
  title: ReactNode;
  /** Time or a short fact beside the title. */
  meta?: ReactNode;
  /** The supporting line under the title. */
  sub?: ReactNode;
  /** A one-line snippet, cut with an ellipsis. */
  snippet?: ReactNode;
  /** At most two StatusChips. */
  chips?: ReactNode;
  /** A number shown on the right, such as a fit score. */
  score?: ReactNode;
  /** The item open in the detail pane. */
  current?: boolean;
  unread?: boolean;
  asChild?: boolean;
}

export function ListRow({
  title,
  meta,
  sub,
  snippet,
  chips,
  score,
  current = false,
  unread = false,
  asChild = false,
  className,
  children,
  ...props
}: ListRowProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="list-row"
      type={asChild ? undefined : "button"}
      aria-current={current ? "true" : undefined}
      className={cn("ce-row", unread && "ce-row--unread", className)}
      {...props}
    >
      {asChild ? <Slottable>{children}</Slottable> : null}
      <span className="ce-row__main">
        <span className="ce-row__top">
          <span className="ce-row__title">{title}</span>
          {meta === undefined ? null : <span className="ce-row__meta">{meta}</span>}
        </span>
        {sub === undefined ? null : <span className="ce-row__sub">{sub}</span>}
        {snippet === undefined ? null : (
          <span className="ce-row__sub ce-row__snippet">{snippet}</span>
        )}
        {chips === undefined ? null : <span className="ce-row__chips">{chips}</span>}
      </span>
      {score === undefined ? null : <span className="ce-row__score">{score}</span>}
    </Comp>
  );
}

/** The list around rows. */
export function List({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="list" className={cn("ce-list", className)} {...props} />;
}
