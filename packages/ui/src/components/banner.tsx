/**
 * Banner: a state that affects the whole screen (sending paused, credits low,
 * setup incomplete), with the fix (design/system/components/Banner).
 */
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

export interface BannerProps extends ComponentProps<"div"> {
  /** `info` for neutral states such as setup incomplete. */
  tone?: "caution" | "info";
  actions?: ReactNode;
}

export function Banner({ tone = "caution", actions, className, children, ...props }: BannerProps) {
  return (
    <div
      data-slot="banner"
      role="status"
      className={cn("ce-banner", tone === "info" && "ce-banner--info", className)}
      {...props}
    >
      <Icon name={tone === "info" ? "information" : "needsYou"} />
      <span>{children}</span>
      {actions === undefined ? null : <div className="ce-banner__actions">{actions}</div>}
    </div>
  );
}
