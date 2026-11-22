/** A part of a persona that is lines of text (titles, signals, pains and the rest) with its why note. */
import type { Lines, LinePart } from "./draft.ts";
import { LinesField } from "./lines-field.tsx";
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
  return (
    <Part legend={`personas.${part}.legend`} hint={`personas.${part}.hint`}>
      <LinesField
        item={`personas.${part}.item`}
        add={`personas.${part}.add`}
        remove={`personas.${part}.remove`}
        values={value.values}
        onChange={(values) => {
          onChange({ ...value, values });
        }}
      />
      <WhyField
        value={value.why}
        onChange={(why) => {
          onChange({ ...value, why });
        }}
      />
    </Part>
  );
}
