/** Which companies fit a persona: industries, a staff range and where they are, with the why note. */
import { useMemo } from "react";
import type { PersonaDraft } from "./draft.ts";
import { Part } from "./part.tsx";
import { StaffField } from "./staff-field.tsx";
import { INDUSTRY_SUGGESTIONS, placeSuggestions } from "./suggestions.ts";
import { TagsField } from "./tags-field.tsx";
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
  const places = useMemo(placeSuggestions, []);
  const change = (next: Partial<Companies>) => {
    onChange({ ...value, ...next });
  };
  return (
    <Part legend="personas.companies.legend" hint="personas.companies.hint">
      <TagsField
        legend="personas.industries.legend"
        example="personas.industries.placeholder"
        values={value.industries}
        suggestions={INDUSTRY_SUGGESTIONS}
        onChange={(industries) => {
          change({ industries });
        }}
      />
      <StaffField value={value} problem={problem} onChange={change} />
      <TagsField
        legend="personas.locations.legend"
        example="personas.locations.placeholder"
        values={value.locations}
        suggestions={places}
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
