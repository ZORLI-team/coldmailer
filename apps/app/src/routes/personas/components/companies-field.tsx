/** Which companies fit a persona: industries, a staff range and where they are, with the why note. */
import { Field, Input } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { PersonaDraft } from "./draft.ts";
import { LinesField } from "./lines-field.tsx";
import { Part } from "./part.tsx";
import { WhyField } from "./why-field.tsx";

type Companies = PersonaDraft["companies"];

export function CompaniesField({
  value,
  problem,
  onChange,
}: {
  value: Companies;
  /** What is wrong with the staff range, in words. */
  problem: string | undefined;
  onChange: (next: Companies) => void;
}) {
  const change = (next: Partial<Companies>) => {
    onChange({ ...value, ...next });
  };
  return (
    <Part legend="personas.companies.legend" hint="personas.companies.hint">
      <LinesField
        legend="personas.industries.legend"
        item="personas.industries.item"
        add="personas.industries.add"
        remove="personas.industries.remove"
        values={value.industries}
        onChange={(industries) => {
          change({ industries });
        }}
      />
      <div className="ce-persona__pair">
        <Field label={t("personas.companies.employeesMin")} error={problem}>
          <Input
            inputMode="numeric"
            value={value.employeesMin}
            onChange={(event) => {
              change({ employeesMin: event.target.value });
            }}
          />
        </Field>
        <Field label={t("personas.companies.employeesMax")}>
          <Input
            inputMode="numeric"
            value={value.employeesMax}
            onChange={(event) => {
              change({ employeesMax: event.target.value });
            }}
          />
        </Field>
      </div>
      <LinesField
        legend="personas.locations.legend"
        item="personas.locations.item"
        add="personas.locations.add"
        remove="personas.locations.remove"
        values={value.locations}
        onChange={(locations) => {
          change({ locations });
        }}
      />
      <WhyField
        value={value.why}
        onChange={(why) => {
          change({ why });
        }}
      />
    </Part>
  );
}
