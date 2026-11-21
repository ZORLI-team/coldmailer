/**
 * EmptyState: what will appear here and the one action that gets people
 * there (design/system/components/EmptyState). No illustrations or jokes.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface EmptyStateProps extends Omit<ComponentProps<"div">, "title"> {
  title: ReactNode;
  /** Why it matters, in one sentence. */
  text?: ReactNode;
  /** One Button. */
  action?: ReactNode;
  /** The heading level that fits the page outline. */
  headingLevel?: 2 | 3;
}

export function EmptyState({
  title,
  text,
  action,
  headingLevel = 2,
  className,
  ...props
}: EmptyStateProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div data-slot="empty-state" className={cn("ce-empty", className)} {...props}>
      <Heading className="ce-empty__title">{title}</Heading>
      {text === undefined ? null : <p className="ce-empty__text">{text}</p>}
      {action}
    </div>
  );
}
