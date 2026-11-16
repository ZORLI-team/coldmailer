/** The seniority levels a persona writes to, one box each, and their why note. */
import { CheckboxField } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { SeniorityLevel } from "../queries.ts";
import { SENIORITY, SENIORITY_ORDER, type PersonaDraft } from "./draft.ts";
import { Part } from "./part.tsx";
import { WhyField } from "./why-field.tsx";

type Seniority = PersonaDraft["seniority"];

export function SeniorityField({
  value,
  onChange,
}: {
  value: Seniority;
  onChange: (next: Seniority) => void;
}) {
  const toggle = (level: SeniorityLevel, on: boolean) => {
    const values = on ? [...value.values, level] : value.values.filter((each) => each !== level);
    onChange({ ...value, values });
  };
  return (
    <Part legend="personas.seniority.legend" hint="personas.seniority.hint">
      <div className="ce-persona__checks">
        {SENIORITY_ORDER.map((level) => (
          <CheckboxField
            key={level}
            label={t(SENIORITY[level])}
            checked={value.values.includes(level)}
            onCheckedChange={(checked) => {
              toggle(level, checked === true);
            }}
          />
        ))}
      </div>
      <WhyField
        value={value.why}
        onChange={(why) => {
          onChange({ ...value, why });
        }}
      />
    </Part>
  );
}
