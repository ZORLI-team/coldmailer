/**
 * Lines of short text in the persona editor (titles, signals, industries
 * and the rest): one labelled field per line, each removable, and a line
 * added up to PERSONA_LIST_ITEMS_MAX. With a legend it is its own group.
 */
import { PERSONA_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, Icon, Input } from "@ce/ui";
import { pew, type PersonasWord } from "./messages.ts";
import { canAddLine } from "./draft.ts";

export interface LinesFieldProps {
  /** The group's name, when the lines are a group of their own. */
  legend?: PersonasWord;
  /** The label of one line: "Title {number}". */
  item: PersonasWord;
  add: PersonasWord;
  remove: PersonasWord;
  values: readonly string[];
  onChange: (values: readonly string[]) => void;
}

export function LinesField({ legend, item, add, remove, values, onChange }: LinesFieldProps) {
  const lines = (
    <>
      {values.map((value, index) => {
        const number = index + 1;
        return (
          <div key={index} className="ce-persona__line">
            <Input
              aria-label={pew(item, { number })}
              value={value}
              maxLength={PERSONA_TEXT_MAX_CHARACTERS}
              onChange={(event) => {
                onChange(values.map((each, at) => (at === index ? event.target.value : each)));
              }}
            />
            <Button
              variant="quiet"
              aria-label={pew(remove, { number })}
              onClick={() => {
                onChange(values.filter((_, at) => at !== index));
              }}
            >
              <Icon name="close" />
            </Button>
          </div>
        );
      })}
      {canAddLine(values) ? (
        <div>
          <Button
            variant="add"
            onClick={() => {
              onChange([...values, ""]);
            }}
          >
            {pew(add)}
          </Button>
        </div>
      ) : null}
    </>
  );
  if (legend === undefined) return lines;
  return (
    <fieldset className="ce-persona__lines">
      <legend className="ui-label">{pew(legend)}</legend>
      {lines}
    </fieldset>
  );
}
