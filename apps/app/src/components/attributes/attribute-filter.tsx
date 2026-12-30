/**
 * Keeps a list to records with a saved detail (CR-261): the attribute, then
 * its value as its type has it: one of its choices, yes or no, words a text
 * contains, or a number's range; or those where it is not set. It shows only
 * when the workspace has an attribute for this kind of record.
 */
import {
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { useState } from "react";
import { ANY_ATTRIBUTE, type AttributeChoice } from "./filter-choice.ts";
import { atw } from "./messages.ts";
import { useAttributeList, type Attribute } from "./queries.ts";

const ANY = "any";
const NOT_SET = "not_set";
/** A choice's own words follow it, so that a choice called "any" is not taken for ANY. */
const VALUE = "value:";

function Pick(props: {
  label: string;
  value: string;
  options: readonly (readonly [value: string, text: string])[];
  onChange: (value: string) => void;
}) {
  return (
    <Field inline label={props.label}>
      {(wiring) => (
        <Select value={props.value} onValueChange={props.onChange}>
          <SelectTrigger {...wiring}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {props.options.map(([value, text]) => (
              <SelectItem key={value} value={value}>
                {text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

/** Text the list is asked for on Enter or on leaving the field, not at each key. */
function Typed(props: {
  label: string;
  type: "text" | "number";
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(props.value);
  const commit = () => {
    if (draft.trim() !== props.value) props.onChange(draft.trim());
  };
  return (
    <Field inline label={props.label}>
      <Input
        type={props.type}
        {...(props.type === "number" ? { step: "any" } : {})}
        autoComplete="off"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
    </Field>
  );
}

function valuesOf({ valueType, choices }: Attribute): (readonly [string, string])[] {
  if (valueType === "choice") return (choices ?? []).map((each) => [`${VALUE}${each}`, each]);
  if (valueType === "yes_no")
    return [
      [`${VALUE}yes`, atw("attributes.yes")],
      [`${VALUE}no`, atw("attributes.no")],
    ];
  return [];
}

function ValueFields(props: {
  attribute: Attribute;
  choice: AttributeChoice;
  onChange: (choice: AttributeChoice) => void;
}) {
  const { attribute, choice, onChange } = props;
  const picked = { ...ANY_ATTRIBUTE, attribute: attribute.id };
  const { valueType } = attribute;
  const listed = valueType === "choice" || valueType === "yes_no";
  return (
    <>
      <Pick
        label={atw("attributes.filter.value")}
        value={
          choice.notSet ? NOT_SET : listed && choice.value !== "" ? `${VALUE}${choice.value}` : ANY
        }
        options={[
          [ANY, atw("attributes.filter.isSet")],
          ...valuesOf(attribute),
          [NOT_SET, atw("attributes.notSet")],
        ]}
        onChange={(value) => {
          onChange({
            ...picked,
            notSet: value === NOT_SET,
            value: value.startsWith(VALUE) ? value.slice(VALUE.length) : "",
          });
        }}
      />
      {choice.notSet || listed ? null : valueType === "number" ? (
        <>
          <Typed
            type="number"
            label={atw("attributes.filter.atLeast")}
            value={choice.atLeast}
            onChange={(atLeast) => {
              onChange({ ...choice, atLeast });
            }}
          />
          <Typed
            type="number"
            label={atw("attributes.filter.atMost")}
            value={choice.atMost}
            onChange={(atMost) => {
              onChange({ ...choice, atMost });
            }}
          />
        </>
      ) : (
        <Typed
          type="text"
          label={atw("attributes.filter.contains")}
          value={choice.value}
          onChange={(value) => {
            onChange({ ...choice, value });
          }}
        />
      )}
    </>
  );
}

export function AttributeFilter(props: {
  target: "company" | "contact";
  value: AttributeChoice;
  onChange: (choice: AttributeChoice) => void;
}) {
  const { target, value, onChange } = props;
  const all = useAttributeList().data?.items ?? [];
  const attributes = all.filter(({ appliesTo }) => appliesTo === target);
  if (attributes.length === 0) return null;
  const chosen = attributes.find(({ id }) => id === value.attribute);
  return (
    <div className="ce-app-filters" role="group" aria-label={atw("attributes.filter.group")}>
      <Pick
        label={atw("attributes.filter.label")}
        value={chosen?.id ?? ANY}
        options={[
          [ANY, atw("attributes.filter.any")],
          ...attributes.map(({ id, title }) => [id, title] as const),
        ]}
        onChange={(id) => {
          onChange({ ...ANY_ATTRIBUTE, attribute: id === ANY ? null : id });
        }}
      />
      {chosen === undefined ? null : (
        <ValueFields key={chosen.id} attribute={chosen} choice={value} onChange={onChange} />
      )}
    </div>
  );
}
