/** Several of a list, each with a box (CR-185): labels, personas, campaigns, or the steps before. */
import { CheckboxField } from "@ce/ui";

export interface Pick<Value extends string> {
  readonly value: Value;
  readonly label: string;
}

export function Picks<Value extends string>({
  label,
  options,
  picked,
  onChange,
}: {
  label: string;
  options: readonly Pick<Value>[];
  picked: readonly Value[];
  onChange: (picked: Value[]) => void;
}) {
  return (
    <fieldset className="ce-task-rule__picks">
      <legend className="ui-label">{label}</legend>
      <div className="ce-task-rule__boxes">
        {options.map(({ value, label: name }) => (
          <CheckboxField
            key={value}
            label={name}
            checked={picked.includes(value)}
            onCheckedChange={(checked) => {
              const rest = picked.filter((each) => each !== value);
              onChange(checked === true ? [...rest, value] : rest);
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
