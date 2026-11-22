/**
 * How research reads each company for a persona: the pages to look for, the
 * page budget (up to RESEARCH_MAX_PAGES) and the fit score that qualifies a
 * company (out of FIT_SCORE_MAX), with the why note.
 */
import { FIT_SCORE_MAX, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import { Field, Input } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { PersonaDraft } from "./draft.ts";
import { LinesField } from "./lines-field.tsx";
import { Part } from "./part.tsx";
import { WhyField } from "./why-field.tsx";

type Research = PersonaDraft["research"];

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
      <LinesField
        legend="personas.pages.legend"
        item="personas.pages.item"
        add="personas.pages.add"
        remove="personas.pages.remove"
        values={value.pages}
        onChange={(pages) => {
          change({ pages });
        }}
      />
      <div className="ce-persona__pair">
        <Field
          label={t("personas.research.maxPages")}
          hint={t("personas.research.maxPagesHint", { max: RESEARCH_MAX_PAGES })}
          error={problems.maxPages}
        >
          <Input
            inputMode="numeric"
            value={value.maxPages}
            onChange={(event) => {
              change({ maxPages: event.target.value });
            }}
          />
        </Field>
        <Field
          label={t("personas.research.fitThreshold")}
          hint={t("personas.research.fitThresholdHint", { max: FIT_SCORE_MAX })}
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
