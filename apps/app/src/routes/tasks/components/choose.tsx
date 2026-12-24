/** One choice of a few, inside a Field (CR-185). */
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type FieldControlProps,
} from "@ce/ui";
import { tkw } from "./messages.ts";

export interface ChooseProps<Value extends string> {
  wiring: FieldControlProps;
  value: Value | "";
  disabled?: boolean;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}

export function Choose<Value extends string>(props: ChooseProps<Value>) {
  const { wiring, value, disabled = false, options, onChange } = props;
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        const option = options.find((each) => each.value === next);
        if (option !== undefined) onChange(option.value);
      }}
    >
      <SelectTrigger {...wiring}>
        <SelectValue placeholder={tkw("finish.choose")} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
