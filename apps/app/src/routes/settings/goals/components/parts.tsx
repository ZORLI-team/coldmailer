/** One win, and one fact to keep, of a goal while it is being written (CR-255). */
import {
  ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS,
  ATTRIBUTE_TITLE_MAX_CHARACTERS,
  GOAL_NAME_MAX_CHARACTERS,
  GOAL_TEXT_MAX_CHARACTERS,
  WIN_CHECK_DAYS_MAX,
} from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, Textarea } from "@ce/ui";
import type { ReactNode } from "react";
import { Choose } from "../../../tasks/components/choose.tsx";
import { daysOf, type KeepDraft, type WinDraft } from "./draft.ts";
import { gow } from "./messages.ts";

const TARGETS = ["contact", "company"] as const;
const TYPES = ["text", "link", "number", "yes_no"] as const;

interface PartProps<Draft> {
  part: Draft;
  /** From 1. */
  number: number;
  /** Whether the person tried to save, so what is missing is marked. */
  tried: boolean;
  onChange: (change: Partial<Draft>) => void;
  onRemove: () => void;
}

/** The words under a box left empty on a save. */
export const missing = (tried: boolean, text: string) =>
  tried && text.trim() === "" ? gow("needed") : undefined;

function Box(props: {
  heading: string;
  remove: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <fieldset className="ce-task-type__field" aria-label={props.heading}>
      <div className="ce-task-type__head">
        <span className="ui-label">{props.heading}</span>
        <Button size="sm" variant="quiet" aria-label={props.remove} onClick={props.onRemove}>
          {gow("remove")}
        </Button>
      </div>
      {props.children}
    </fieldset>
  );
}

export function WinPart({ part, number, tried, onChange, onRemove }: PartProps<WinDraft>) {
  const wrongDays = tried && daysOf(part.days) === null;
  return (
    <Box
      heading={gow("win.heading", { number })}
      remove={gow("win.removeOne", { number })}
      onRemove={onRemove}
    >
      <Field label={gow("win.name")} hint={gow("win.nameHint")} error={missing(tried, part.name)}>
        <Input
          value={part.name}
          maxLength={GOAL_NAME_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ name: event.target.value });
          }}
        />
      </Field>
      <CheckboxField
        label={gow("win.checked")}
        checked={part.checked}
        onCheckedChange={(checked) => {
          onChange({ checked: checked === true });
        }}
      />
      {part.checked ? (
        <>
          <Field
            label={gow("win.check")}
            hint={gow("win.checkHint")}
            error={missing(tried, part.check)}
          >
            <Textarea
              rows={2}
              value={part.check}
              maxLength={GOAL_TEXT_MAX_CHARACTERS}
              onChange={(event) => {
                onChange({ check: event.target.value });
              }}
            />
          </Field>
          <Field
            label={gow("win.days")}
            error={wrongDays ? gow("win.daysError", { max: WIN_CHECK_DAYS_MAX }) : undefined}
          >
            <Input
              inputMode="numeric"
              value={part.days}
              onChange={(event) => {
                onChange({ days: event.target.value });
              }}
            />
          </Field>
        </>
      ) : null}
    </Box>
  );
}

export function KeepPart({ part, number, tried, onChange, onRemove }: PartProps<KeepDraft>) {
  return (
    <Box
      heading={gow("keep.heading", { number })}
      remove={gow("keep.removeOne", { number })}
      onRemove={onRemove}
    >
      <Field label={gow("keep.title")} error={missing(tried, part.title)}>
        <Input
          value={part.title}
          maxLength={ATTRIBUTE_TITLE_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ title: event.target.value });
          }}
        />
      </Field>
      <Field label={gow("keep.description")} error={missing(tried, part.description)}>
        <Textarea
          rows={2}
          value={part.description}
          maxLength={ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ description: event.target.value });
          }}
        />
      </Field>
      <div className="ce-settings__fields">
        <Field label={gow("keep.appliesTo")}>
          {(wiring) => (
            <Choose
              wiring={wiring}
              value={part.appliesTo}
              options={TARGETS.map((value) => ({ value, label: gow(`keep.appliesTo.${value}`) }))}
              onChange={(appliesTo) => {
                onChange({ appliesTo });
              }}
            />
          )}
        </Field>
        <Field label={gow("keep.valueType")}>
          {(wiring) => (
            <Choose
              wiring={wiring}
              value={part.valueType}
              options={TYPES.map((value) => ({ value, label: gow(`keep.valueType.${value}`) }))}
              onChange={(valueType) => {
                onChange({ valueType });
              }}
            />
          )}
        </Field>
      </div>
    </Box>
  );
}
