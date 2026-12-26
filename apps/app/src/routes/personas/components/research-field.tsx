/**
 * How research reads each company for a persona: the pages to look for and the
 * page budget (up to RESEARCH_MAX_PAGES), with the why note. The rules alone
 * decide whether a company fits, so no score is asked for (CR-222).
 */
import { RESEARCH_MAX_PAGES } from "@ce/core/constants";
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { pew } from "./messages.ts";
import type { PersonaDraft } from "./draft.ts";
import { Part } from "./part.tsx";
import { PAGE_SUGGESTIONS } from "./suggestions.ts";
import { TagsField } from "./tags-field.tsx";
import { WhyField } from "./why-field.tsx";

type Research = PersonaDraft["research"];

/** "1" up to RESEARCH_MAX_PAGES. */
const PAGE_BUDGETS = Array.from({ length: RESEARCH_MAX_PAGES }, (_, index) => String(index + 1));

export function ResearchField({
  value,
  problems,
  onChange,
}: {
  value: Research;
  problems: { maxPages: string | undefined };
  onChange: (next: Research) => void;
}) {
  const change = (next: Partial<Research>) => {
    onChange({ ...value, ...next });
  };
  return (
    <Part legend="personas.research.legend" hint="personas.research.hint">
      <TagsField
        legend="personas.pages.legend"
        example="personas.pages.placeholder"
        values={value.pages}
        suggestions={PAGE_SUGGESTIONS}
        onChange={(pages) => {
          change({ pages });
        }}
      />
      <Field
        label={pew("personas.research.maxPages")}
        hint={pew("personas.research.maxPagesHint", { max: RESEARCH_MAX_PAGES })}
        error={problems.maxPages}
      >
        {(control) => (
          <Select
            value={value.maxPages}
            onValueChange={(maxPages) => {
              change({ maxPages });
            }}
          >
            <SelectTrigger {...control}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_BUDGETS.map((pages) => (
                <SelectItem key={pages} value={pages}>
                  {pages}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <WhyField
        value={value.why}
        onChange={(why) => {
          change({ why });
        }}
      />
    </Part>
  );
}
