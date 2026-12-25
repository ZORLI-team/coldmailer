/**
 * Field: a visible label over one control, with an optional hint or error
 * (design/system/components/Field). The control gets the id, aria-describedby
 * and, with an error, aria-invalid, so it never needs wiring by hand. For a
 * composed control (a Select), pass a function that spreads them onto the
 * focusable part.
 */
import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface FieldControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
}

export interface FieldProps {
  label: ReactNode;
  /** An example or a rule, shown under the control. */
  hint?: ReactNode;
  /** What is wrong and how to fix it; marks the control invalid. */
  error?: ReactNode;
  /** In a row of filters: the label beside the control instead of over it, except on a phone (CR-205). */
  inline?: boolean;
  className?: string;
  children: ReactElement<FieldControlProps> | ((control: FieldControlProps) => ReactNode);
}

export function Field({ label, hint, error, inline = false, className, children }: FieldProps) {
  const generated = useId();
  const own: FieldControlProps = typeof children === "function" ? {} : children.props;
  const id = own.id ?? generated;
  const hintId = hint === undefined ? undefined : `${id}-hint`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [own["aria-describedby"], hintId, errorId].filter(Boolean).join(" ");
  const wiring: FieldControlProps = {
    id,
    "aria-describedby": describedBy === "" ? undefined : describedBy,
    "aria-invalid": error === undefined ? own["aria-invalid"] : true,
  };
  const control =
    typeof children === "function" ? children(wiring) : cloneElement(children, wiring);
  return (
    <div data-slot="field" className={cn("ce-field", inline && "ce-field--inline", className)}>
      <label htmlFor={id}>{label}</label>
      {control}
      {hint === undefined ? null : (
        <span id={hintId} className="ce-field__hint">
          {hint}
        </span>
      )}
      {error === undefined ? null : (
        <span id={errorId} className="ce-field__error">
          {error}
        </span>
      )}
    </div>
  );
}
