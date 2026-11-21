/**
 * Button, ported from the admin-dashboard's shadcn/ui button and restyled to
 * the design system's ce-btn (design/system/components/Button). One primary
 * button per screen; `asChild` renders a link styled as a button.
 */
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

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
  };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  const type = asChild ? undefined : (props.type ?? "button");
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
      type={type}
    />
  );
}
