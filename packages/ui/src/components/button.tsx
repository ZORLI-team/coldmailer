/**
 * Button, ported from the admin-dashboard's shadcn/ui button and restyled to
 * the design system's ce-btn (design/system/components/Button). One primary
 * button per screen; `asChild` renders a link styled as a button. `busy`
 * marks the action as running: the button says aria-busy and aria-disabled,
 * ignores presses and shows a Spinner before its label. It stays focusable,
 * so focus is not dropped to the page while the action runs (CR-139).
 */
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";
import { Spinner } from "./spinner.tsx";

export const buttonVariants = cva("ce-btn", {
  variants: {
    variant: {
      secondary: "",
      primary: "ce-btn--primary",
      quiet: "ce-btn--quiet",
      add: "ce-btn--add",
      caution: "ce-btn--caution",
    },
    size: { md: "", sm: "ce-btn--sm", lg: "ce-btn--lg" },
  },
  defaultVariants: { variant: "secondary", size: "md" },
});

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element (a link) with the button's look. */
    asChild?: boolean;
    /** The button's action is running: aria-busy, presses ignored, a Spinner before the label. */
    busy?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  busy = false,
  disabled,
  children,
  type = "button",
  onClick,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot data-slot="button" className={classes} onClick={onClick} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button
      data-slot="button"
      className={classes}
      {...props}
      type={type}
      // Busy wins: a native `disabled` would drop focus to the page (CR-227).
      disabled={disabled === true && !busy}
      aria-disabled={busy ? true : undefined}
      aria-busy={busy ? true : undefined}
      onClick={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}
