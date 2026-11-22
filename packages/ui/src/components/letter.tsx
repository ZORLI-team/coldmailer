/**
 * Letter: any email a prospect reads or wrote, set in the Letter family
 * (design/system/components/Letter). Use it nowhere else.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface LetterProps extends ComponentProps<"article"> {
  /** The subject line, in the interface family above the body. */
  subject?: ReactNode;
}

export function Letter({ subject, className, children, ...props }: LetterProps) {
  return (
    <article data-slot="letter" className={cn("ce-letter", className)} {...props}>
      {subject === undefined ? null : <span className="ce-letter__subject">{subject}</span>}
      {children}
    </article>
  );
}

/** An AI fill-in inside a template ("opener from evidence"); never in a final draft. */
export function LetterSlot({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="letter-slot" className={cn("ce-slot", className)} {...props} />;
}
