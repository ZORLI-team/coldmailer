/**
 * TagInput: several short values, each a tag with a remove button, added by
 * typing or picked from suggestions (the Combobox pattern for many values,
 * design/system/components/Combobox). Any text may be added: suggestions
 * help, they do not limit. Enter adds what is typed, so does leaving the
 * field, and pasted lines become one tag each.
 */
import { useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";
import type { FieldControlProps } from "./field.tsx";

/** How many suggestions show at a time. */
const SHOWN = 8;

export interface TagInputProps extends FieldControlProps {
  /** Names the input when no Field does. */
  "aria-label"?: string;
  values: readonly string[];
  onChange: (values: readonly string[]) => void;
  suggestions?: readonly string[];
  /** "Remove Founder". */
  removeLabel: (value: string) => string;
  /** The row that adds what is typed: "Add “Studio owner”". */
  addLabel: (text: string) => string;
  /** Names the list of suggestions. */
  suggestionsLabel: string;
  placeholder?: string;
  maxItems?: number;
  maxLength?: number;
  className?: string;
}

const same = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

/** `values` with each of `texts` not there yet, a suggestion's own spelling kept. */
function withTags(
  values: readonly string[],
  texts: readonly string[],
  suggestions: readonly string[],
  maxItems: number,
): readonly string[] {
  const next = [...values];
  for (const text of texts) {
    const typed = text.trim();
    if (typed === "" || next.length >= maxItems || next.some((each) => same(each, typed))) continue;
    next.push(suggestions.find((each) => same(each, typed)) ?? typed);
  }
  return next.length === values.length ? values : next;
}

export function TagInput(props: TagInputProps) {
  const { values, onChange, suggestions = [], removeLabel, addLabel, suggestionsLabel } = props;
  const { placeholder, maxItems = Infinity, maxLength, className } = props;
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const full = values.length >= maxItems;

  const typed = text.trim();
  const matches = suggestions
    .filter((each) => !values.some((value) => same(value, each)))
    .filter((each) => each.toLowerCase().includes(typed.toLowerCase()))
    .slice(0, SHOWN);
  const isNew = typed !== "" && ![...values, ...matches].some((each) => same(each, typed));
  const options = [
    ...matches.map((value) => ({ value, label: value })),
    ...(isNew ? [{ value: typed, label: addLabel(typed) }] : []),
  ];
  const shown = open && !full && options.length > 0;
  const optionId = (index: number) => `${listId}-${String(index)}`;

  const add = (texts: readonly string[]) => {
    const next = withTags(values, texts, suggestions, maxItems);
    if (next !== values) onChange(next);
    setText("");
    setActive(-1);
  };
  const remove = (index: number) => {
    onChange(values.filter((_, at) => at !== index));
    input.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // A key that ends a word being composed (an input method's) is not ours.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      add([(shown ? options[active]?.value : undefined) ?? text]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(
        active === -1 && step === -1
          ? options.length - 1
          : (active + step + options.length) % options.length,
      );
    } else if (event.key === "Escape" && shown) {
      // Closes the list and keeps what is typed.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActive(-1);
    } else if (event.key === "Backspace" && text === "" && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text");
    if (!/[\r\n]/.test(pasted.trim())) return;
    event.preventDefault();
    add(pasted.split(/[\r\n]+/).map((line) => line.trim().slice(0, maxLength)));
  };

  return (
    <div className={cn("ce-ui-tags", className)} data-slot="tag-input">
      <div
        className="ce-combobox__control"
        aria-invalid={props["aria-invalid"]}
        onMouseDown={(event) => {
          // A click on the space around the tags types into the field.
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          input.current?.focus();
        }}
      >
        {values.map((value, index) => (
          <span key={value} className="ce-tag">
            {value}
            <button
              type="button"
              aria-label={removeLabel(value)}
              onClick={() => {
                remove(index);
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
        <input
          ref={input}
          type="text"
          role="combobox"
          autoComplete="off"
          id={props.id}
          aria-label={props["aria-label"]}
          aria-describedby={props["aria-describedby"]}
          aria-invalid={props["aria-invalid"]}
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={shown ? listId : undefined}
          aria-activedescendant={shown && active >= 0 ? optionId(active) : undefined}
          readOnly={full}
          maxLength={maxLength}
          placeholder={values.length === 0 ? placeholder : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onClick={() => {
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => {
            setOpen(false);
            add([text]);
          }}
        />
      </div>
      {shown ? (
        <div
          id={listId}
          role="listbox"
          aria-label={suggestionsLabel}
          className="ce-combobox__list ce-ui-tags__list"
        >
          {options.map((option, index) => (
            <div
              key={option.label}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              className="ce-combobox__option"
              // Keeps the focus in the input, so leaving it does not add half a word.
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                add([option.value]);
              }}
            >
              {option.label}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
