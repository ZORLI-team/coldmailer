/**
 * SegmentedControl: one of two to four levels that apply at once, such as how
 * much the agent may do on its own (design/system/components/SegmentedControl).
 * Native radios, so arrow keys move between levels.
 */
import { useId, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface SegmentedOption<Value extends string> {
  value: Value;
  label: ReactNode;
}

export interface SegmentedControlProps<Value extends string> {
  /** Names the group for assistive technology. */
  label: string;
  options: readonly SegmentedOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  name?: string;
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  name,
  disabled = false,
  className,
}: SegmentedControlProps<Value>) {
  const generated = useId();
  return (
    <div
      data-slot="segmented-control"
      role="radiogroup"
      aria-label={label}
      className={cn("ce-segmented", className)}
    >
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name ?? generated}
            value={option.value}
            checked={option.value === value}
            disabled={disabled}
            onChange={() => {
              onValueChange(option.value);
            }}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}
