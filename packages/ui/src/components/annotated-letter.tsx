/**
 * AnnotatedLetter: an email whose claims carry footnotes, with the evidence
 * beside it like margin notes (design/system/components/AnnotatedLetter).
 * The notes move under the letter below 768px.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Letter } from "./letter.tsx";

export interface AnnotatedLetterProps extends Omit<ComponentProps<"div">, "children"> {
  /** From, To and Subject lines. */
  head: ReactNode;
  /** The letter's paragraphs, with EvidenceRef numbers. */
  children: ReactNode;
  /** Evidence items in citation order. */
  notes: ReactNode;
  /** Names the notes column for assistive technology. */
  notesLabel: string;
}

export function AnnotatedLetter({
  head,
  children,
  notes,
  notesLabel,
  className,
  ...props
}: AnnotatedLetterProps) {
  return (
    <div data-slot="annotated-letter" className={cn("ce-annotated", className)} {...props}>
      <div className="ce-annotated__letter">
        <div className="ce-annotated__head">{head}</div>
        <Letter>{children}</Letter>
      </div>
      <aside className="ce-annotated__notes" aria-label={notesLabel}>
        {notes}
      </aside>
    </div>
  );
}
