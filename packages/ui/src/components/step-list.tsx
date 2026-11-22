/**
 * StepList: an ordered process, such as a sequence's emails and waits
 * (design/system/components/StepList). `row` lays steps across on wide
 * screens and stacks them below 768px.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface StepListProps extends ComponentProps<"ol"> {
  row?: boolean;
}

export function StepList({ row = false, className, ...props }: StepListProps) {
  return (
    <ol
      data-slot="step-list"
      className={cn("ce-steps", row && "ce-steps--row", className)}
      {...props}
    />
  );
}

export interface StepProps extends Omit<ComponentProps<"li">, "title"> {
  number: number;
  title: ReactNode;
  note?: ReactNode;
  done?: boolean;
  /** The last step draws no line after its number. */
  last?: boolean;
}

export function Step({
  number,
  title,
  note,
  done = false,
  last = false,
  className,
  ...props
}: StepProps) {
  return (
    <li data-slot="step" className={cn("ce-step", done && "ce-step--done", className)} {...props}>
      <span className="ce-step__rail" aria-hidden="true">
        <span className="ce-step__num">{number}</span>
        {last ? null : <span className="ce-step__line" />}
      </span>
      <span className="ce-step__body">
        <span className="ce-step__title">{title}</span>
        {note === undefined ? null : <span className="ce-step__note">{note}</span>}
      </span>
    </li>
  );
}
