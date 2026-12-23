/**
 * How research reads each company for a persona: the pages to look for, the
 * page budget (up to RESEARCH_MAX_PAGES) and the fit score that qualifies a
 * company (out of FIT_SCORE_MAX), with the why note.
 */
import { FIT_SCORE_MAX, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import {
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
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
  problems: { maxPages: string | undefined; fitThreshold: string | undefined };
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
      <div className="ce-persona__pair">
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
        <Field
          label={pew("personas.research.fitThreshold")}
          hint={pew("personas.research.fitThresholdHint", { max: FIT_SCORE_MAX })}
          error={problems.fitThreshold}
        >
          <Input
            inputMode="numeric"
            value={value.fitThreshold}
            onChange={(event) => {
              change({ fitThreshold: event.target.value });
            }}
          />
        </Field>
      </div>
      <WhyField
        value={value.why}
        onChange={(why) => {
          change({ why });
        }}
      />
    </Part>
  );
}
