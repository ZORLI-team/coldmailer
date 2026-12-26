/** One labelled choice among a few, as radios (Radix RadioGroup from @ce/ui). */
import { RadioGroup, RadioGroupItem } from "@ce/ui";
import { useId } from "react";

export interface ChoiceProps<Value extends string> {
  label: string;
  hint?: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
  disabled?: boolean;
}

export function Choice<Value extends string>({
  label,
  hint,
  value,
  options,
  onChange,
  disabled = false,
}: ChoiceProps<Value>) {
  const id = useId();
  return (
    <div className="ce-field">
      <span id={id}>{label}</span>
      {hint === undefined ? null : <span className="ui-small">{hint}</span>}
      <RadioGroup
        aria-labelledby={id}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          const option = options.find((each) => each.value === next);
          if (option !== undefined) onChange(option.value);
        }}
      >
        {options.map((option) => (
          <RadioGroupItem key={option.value} value={option.value} label={option.label} />
        ))}
      </RadioGroup>
    </div>
  );
}
