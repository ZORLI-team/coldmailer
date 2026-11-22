/**
 * ChoiceCards and CheckCards: one question's options as large cards (T-093,
 * CR-114; board Patterns), each with a one-line why, never a long form. One
 * choice (radios) or several (checkboxes), in a fieldset its legend names.
 * The whole card is the target: each card is a native radio or checkbox
 * inside its label, so a click anywhere on the card picks it and the
 * browser's own keyboard handling applies (arrow keys move between radios).
 * Moved here from the app's wizards (CR-120).
 */
import { cn } from "../lib/cn.ts";
import { useId, type ReactNode } from "react";

export interface CardOption<Value extends string> {
  value: Value;
  title: ReactNode;
  /** One line: what it is, or why to pick it. */
  detail?: ReactNode;
  /** Can not be picked; `detail` says why. */
  disabled?: boolean;
}

interface CardsProps<Value extends string> {
  legend: string;
  /** Show the legend only to screen readers (the question already says it). */
  hideLegend?: boolean;
  options: readonly CardOption<Value>[];
  className?: string;
}

function Card<Value extends string>({
  option,
  type,
  name,
  checked,
  onToggle,
}: {
  option: CardOption<Value>;
  type: "radio" | "checkbox";
  name: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
}) {
  const titleId = useId();
  const detailId = useId();
  return (
    <label className="ce-choice-card" data-disabled={option.disabled === true ? "" : undefined}>
      <input
        type={type}
        name={name}
        value={option.value}
        checked={checked}
        disabled={option.disabled === true}
        aria-labelledby={titleId}
        aria-describedby={option.detail === undefined ? undefined : detailId}
        onChange={(event) => {
          onToggle(event.target.checked);
        }}
      />
      <span className="ce-choice-card__text">
        <span id={titleId} className="ce-choice-card__title">
          {option.title}
        </span>
        {option.detail === undefined ? null : (
          <span id={detailId} className="ui-small ce-choice-card__detail">
            {option.detail}
          </span>
        )}
      </span>
    </label>
  );
}

function Legend({ legend, hide }: { legend: string; hide: boolean }) {
  return <legend className={hide ? "ce-sr-only" : "ui-label"}>{legend}</legend>;
}

export function ChoiceCards<Value extends string>({
  legend,
  hideLegend = false,
  options,
  value,
  onChange,
  className,
}: CardsProps<Value> & { value: Value | null; onChange: (value: Value) => void }) {
  const name = useId();
  return (
    <fieldset className={cn("ce-choice-cards", className)}>
      <Legend legend={legend} hide={hideLegend} />
      {options.map((option) => (
        <Card
          key={option.value}
          option={option}
          type="radio"
          name={name}
          checked={option.value === value}
          onToggle={(checked) => {
            if (checked) onChange(option.value);
          }}
        />
      ))}
    </fieldset>
  );
}

export function CheckCards<Value extends string>({
  legend,
  hideLegend = false,
  options,
  values,
  onChange,
  className,
}: CardsProps<Value> & {
  values: readonly Value[];
  onChange: (values: Value[]) => void;
}) {
  const name = useId();
  return (
    <fieldset className={cn("ce-choice-cards", className)}>
      <Legend legend={legend} hide={hideLegend} />
      {options.map((option) => (
        <Card
          key={option.value}
          option={option}
          type="checkbox"
          name={name}
          checked={values.includes(option.value)}
          onToggle={(checked) => {
            onChange(
              checked
                ? [...values.filter((each) => each !== option.value), option.value]
                : values.filter((each) => each !== option.value),
            );
          }}
        />
      ))}
    </fieldset>
  );
}
