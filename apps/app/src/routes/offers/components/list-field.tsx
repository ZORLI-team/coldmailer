/**
 * A list of short lines in the offer editor (value props, proof points):
 * one labelled field per line, each removable, and a line added up to
 * OFFER_LIST_ITEMS_MAX.
 */
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, Icon, Input } from "@ce/ui";
import { useId } from "react";
import { t, type MessageKey } from "../../../messages/index.ts";
import { canAddLine } from "./draft.ts";

export interface ListFieldProps {
  legend: MessageKey;
  hint: MessageKey;
  /** The label of one line: "Value prop {number}". */
  item: MessageKey;
  add: MessageKey;
  remove: MessageKey;
  values: readonly string[];
  onChange: (values: readonly string[]) => void;
}

export function ListField({ legend, hint, item, add, remove, values, onChange }: ListFieldProps) {
  const hintId = useId();
  return (
    <fieldset className="ce-offer__list" aria-describedby={hintId}>
      <legend className="ui-label">{t(legend)}</legend>
      <span id={hintId} className="ce-field__hint">
        {t(hint)}
      </span>
      {values.map((value, index) => {
        const number = index + 1;
        return (
          <div key={index} className="ce-offer__line">
            <Input
              aria-label={t(item, { number })}
              value={value}
              maxLength={OFFER_TEXT_MAX_CHARACTERS}
              onChange={(event) => {
                onChange(values.map((each, at) => (at === index ? event.target.value : each)));
              }}
            />
            <Button
              variant="quiet"
              aria-label={t(remove, { number })}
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
            {t(add)}
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}
