/**
 * A part of a persona that is a list, with its why note: short values
 * (titles, keywords) as tags, sentences (signals, pains, reasons to skip)
 * one a line.
 */
import type { Lines, LinePart } from "./draft.ts";
import { LinesField } from "./lines-field.tsx";
import { TITLE_SUGGESTIONS } from "./suggestions.ts";
import { TagsField } from "./tags-field.tsx";
import { Part } from "./part.tsx";
import { WhyField } from "./why-field.tsx";

export function LinePartField({
  part,
  value,
  onChange,
}: {
  part: LinePart;
  value: Lines;
  onChange: (next: Lines) => void;
}) {
  const setValues = (values: readonly string[]) => {
    onChange({ ...value, values });
  };
  return (
    <Part legend={`personas.${part}.legend`} hint={`personas.${part}.hint`}>
      {part === "titles" || part === "keywords" || part === "negatives" ? (
        <TagsField
          legendHidden
          legend={part === "titles" ? "personas.titles.label" : `personas.${part}.legend`}
          example={`personas.${part}.placeholder`}
          values={value.values}
          {...(part === "titles" ? { suggestions: TITLE_SUGGESTIONS } : {})}
          onChange={setValues}
        />
      ) : (
        <LinesField
          item={`personas.${part}.item`}
          add={`personas.${part}.add`}
          remove={`personas.${part}.remove`}
          values={value.values}
          onChange={setValues}
        />
      )}
      <WhyField
        value={value.why}
        onChange={(why) => {
          onChange({ ...value, why });
        }}
      />
    </Part>
  );
}
