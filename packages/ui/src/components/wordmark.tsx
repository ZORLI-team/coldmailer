/**
 * Wordmark: the product's name with its superscript mark (design system:
 * Wordmark, `ce-wordmark`), from the brand config in @ce/brand (CR-120), so
 * a rebrand changes every header at once. A link with `href`, else text.
 */
import { BRAND } from "@ce/brand";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

export type WordmarkProps = Omit<ComponentProps<"a">, "children">;

export function Wordmark({ href, className, ...props }: WordmarkProps) {
  const mark = BRAND.mark.length > 0 ? <sup>{BRAND.mark}</sup> : null;
  if (href === undefined)
    return (
      <span data-slot="wordmark" className={cn("ce-wordmark", className)}>
        {BRAND.name}
        {mark}
      </span>
    );
  return (
    <a data-slot="wordmark" className={cn("ce-wordmark", className)} href={href} {...props}>
      {BRAND.name}
      {mark}
    </a>
  );
}
