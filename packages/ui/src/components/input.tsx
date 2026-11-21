/** Input and Textarea, ported from shadcn/ui and restyled to ce-input and ce-textarea. */
import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";

export function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return <input data-slot="input" type={type} className={cn("ce-input", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn("ce-textarea", className)} {...props} />;
}

/** The composer's textarea: an email being written, set in the Letter family. */
export function LetterTextarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="letter-textarea"
      className={cn("ce-textarea ce-textarea--letter", className)}
      {...props}
    />
  );
}
