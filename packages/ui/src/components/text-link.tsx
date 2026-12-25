/**
 * TextLink: a link in words (design system: accent marks links), CR-120.
 * Inside a sentence it is underlined too, since colour alone does not tell
 * a link apart (WCAG 1.4.1); `standalone` sets it on its own line or beside
 * buttons, a 44px target on touch screens. `external` opens it in a new tab without
 * handing the page to it (rel noreferrer noopener) and, with
 * `externalHint`, tells screen readers so. Give a router link its look with
 * `asChild`.
 */
import { Slot, Slottable } from "@radix-ui/react-slot";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface TextLinkProps extends ComponentProps<"a"> {
  /** On its own line or in a row of actions: a 44px target on touch screens, no underline until hovered. */
  standalone?: boolean;
  /** The type style: the surrounding text's by default. */
  size?: "body" | "small" | "label";
  /** Another site: opens in a new tab. */
  external?: boolean;
  /** Words read after the link's name when it opens a new tab, such as "(opens in a new tab)". */
  externalHint?: ReactNode;
  asChild?: boolean;
}

export function TextLink({
  standalone = false,
  size,
  external = false,
  externalHint,
  asChild = false,
  className,
  children,
  ...props
}: TextLinkProps) {
  const Comp = asChild ? Slot : "a";
  const hint =
    external && externalHint !== undefined ? (
      <>
        {" "}
        <span className="ce-sr-only">{externalHint}</span>
      </>
    ) : null;
  return (
    <Comp
      data-slot="text-link"
      className={cn(
        "ce-link",
        standalone && "ce-link--standalone",
        size !== undefined && `ui-${size}`,
        className,
      )}
      {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
      {...props}
    >
      {asChild ? <Slottable>{children}</Slottable> : children}
      {hint}
    </Comp>
  );
}
