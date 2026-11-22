/**
 * Evidence: a quote saved from a prospect's own page, numbered so a draft can
 * cite it (design/system/components/Evidence). The marker is for quoted
 * source text only; `checkLabel` shows only once the code check passed.
 */
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

export interface EvidenceProps extends Omit<ComponentProps<"figure">, "children"> {
  /** The citation number, in the order the draft cites it. */
  number: number;
  /** The quoted words, exactly as saved; shown under the marker. */
  quote: ReactNode;
  /** The page and, when it matters, the date it was saved. */
  source: ReactNode;
  /** "Quote matches the saved page": pass it only after the check passed. */
  checkLabel?: ReactNode;
}

export function Evidence({
  number,
  quote,
  source,
  checkLabel,
  className,
  ...props
}: EvidenceProps) {
  return (
    <figure data-slot="evidence" className={cn("ce-evidence", className)} {...props}>
      <span className="ce-evidence__num" aria-hidden="true">
        {number}
      </span>
      <div className="ce-evidence__body">
        <blockquote className="ce-evidence__quote">
          <Mark>{quote}</Mark>
        </blockquote>
        <figcaption className="ce-evidence__source">{source}</figcaption>
        {checkLabel === undefined ? null : (
          <span className="ce-evidence__check">
            <Icon name="verified" />
            {checkLabel}
          </span>
        )}
      </div>
    </figure>
  );
}

/** The marker highlight: only around words copied from a saved source. */
export function Mark({ className, ...props }: ComponentProps<"mark">) {
  return <mark data-slot="mark" className={cn("ce-mark", className)} {...props} />;
}

export interface EvidenceRefProps extends Omit<ComponentProps<"a">, "href" | "children"> {
  number: number;
  /** The id of the Evidence item it points to. */
  target: string;
  /** Read out in place of the bare number, for example "Evidence 1". */
  label: string;
}

/** The superscript footnote inside a draft, linking to its Evidence item. */
export function EvidenceRef({ number, target, label, className, ...props }: EvidenceRefProps) {
  return (
    <a
      data-slot="evidence-ref"
      href={`#${target}`}
      aria-label={label}
      className={cn("ce-ref", className)}
      {...props}
    >
      {number}
    </a>
  );
}
