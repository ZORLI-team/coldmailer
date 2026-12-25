/**
 * Board (CR-206): work as cards in one column per state, read from left to
 * right (design/system/components/Board). Each column keeps its name and
 * count in place and scrolls on its own; on a phone the columns stand side
 * by side and scroll sideways. A card is its child link with `asChild`.
 */
import { Slot, Slottable } from "@radix-ui/react-slot";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { ChartSwatch, type ChartTone } from "./chart.tsx";

export function Board({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="board" role="group" className={cn("ce-board", className)} {...props} />;
}

export interface BoardColumnProps {
  title: string;
  tone: ChartTone;
  /** How many there are in all, also those not shown; left off while unknown. */
  count?: string | undefined;
  /** The cards, each in a `li`; or what to say when there are none. */
  children: ReactNode;
  /** Under the cards, such as a link to the rest. */
  foot?: ReactNode;
}

export function BoardColumn({ title, tone, count, children, foot }: BoardColumnProps) {
  return (
    <section className="ce-board__column" aria-label={title}>
      <h2 className="ce-board__head">
        <ChartSwatch tone={tone} />
        {title}
        {count === undefined ? null : <span className="ce-board__count">{count}</span>}
      </h2>
      <div className="ce-board__body">
        {children}
        {foot}
      </div>
    </section>
  );
}

export interface BoardCardProps extends Omit<ComponentProps<"a">, "title"> {
  title: ReactNode;
  /** Why it stands here, or what it is. */
  sub?: ReactNode;
  chips?: ReactNode;
  /** The last line: its kind, a time. */
  meta?: ReactNode;
  current?: boolean;
  asChild?: boolean;
}

export function BoardCard({
  title,
  sub,
  chips,
  meta,
  current = false,
  asChild = false,
  className,
  children,
  ...props
}: BoardCardProps) {
  const Comp = asChild ? Slot : "a";
  return (
    <Comp
      data-slot="board-card"
      aria-current={current ? "true" : undefined}
      className={cn("ce-board-card", className)}
      {...props}
    >
      {asChild ? <Slottable>{children}</Slottable> : null}
      <span className="ce-board-card__title">{title}</span>
      {sub === undefined ? null : <span className="ce-board-card__sub">{sub}</span>}
      {chips === undefined ? null : <span className="ce-board-card__chips">{chips}</span>}
      {meta === undefined ? null : <span className="ce-board-card__meta">{meta}</span>}
    </Comp>
  );
}
