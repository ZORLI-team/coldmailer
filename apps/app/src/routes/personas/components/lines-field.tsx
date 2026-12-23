/**
 * Lines of text in the persona editor (signals, pains, reasons to skip): one
 * labelled field per line, each removable, and a line added up to
 * PERSONA_LIST_ITEMS_MAX. Short values are tags (`tags-field.tsx`).
 */
import { PERSONA_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, Icon, Input } from "@ce/ui";
import { pew, type PersonasWord } from "./messages.ts";
import { canAddLine } from "./draft.ts";

export interface LinesFieldProps {
  /** The label of one line: "Title {number}". */
  item: PersonasWord;
  add: PersonasWord;
  remove: PersonasWord;
  values: readonly string[];
  onChange: (values: readonly string[]) => void;
}

export function LinesField({ item, add, remove, values, onChange }: LinesFieldProps) {
  return (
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
}
