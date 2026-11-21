/**
 * WhyDisclosure: what an agent conclusion rests on, on demand
 * (design/system/components/WhyDisclosure). One sentence of reasoning, then
 * the quoted words; never a model's raw chain of thought.
 */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface WhyDisclosureProps extends Omit<ComponentProps<"details">, "title"> {
  /** The question, for example "Why interested?". */
  summary: ReactNode;
}

export function WhyDisclosure({ summary, className, children, ...props }: WhyDisclosureProps) {
  return (
    <details data-slot="why-disclosure" className={cn("ce-why", className)} {...props}>
      <summary>{summary}</summary>
      <div className="ce-why__body">{children}</div>
    </details>
  );
}
