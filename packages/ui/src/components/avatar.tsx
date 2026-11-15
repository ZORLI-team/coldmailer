/**
 * Avatar: a person's or workspace's initials; no photos
 * (design/system/components/Avatar). Pair it with the name, or give it a label.
 */
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

export interface AvatarProps extends ComponentProps<"span"> {
  initials: string;
  kind?: "person" | "workspace";
  size?: "sm" | "md" | "lg";
  /** The name, when it is not written beside the avatar. */
  label?: string;
}

const sizeClass = { sm: "ce-avatar--sm", md: "", lg: "ce-avatar--lg" } as const;

export function Avatar({
  initials,
  kind = "person",
  size = "md",
  label,
  className,
  ...props
}: AvatarProps) {
  const a11y = label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label };
  return (
    <span
      data-slot="avatar"
      className={cn(
        "ce-avatar",
        kind === "workspace" && "ce-avatar--workspace",
        sizeClass[size],
        className,
      )}
      {...a11y}
      {...props}
    >
      {initials}
    </span>
  );
}
