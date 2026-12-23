/**
 * Combobox (design/system/components/Combobox): picks one value from a long
 * list by typing part of it. A Popover holding Command; the button wires into
 * a Field as a Select's does. Under ten choices, use a Select instead. For
 * several values, use TagInput.
 */
import { useId, useState } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command.tsx";
import type { FieldControlProps } from "./field.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.tsx";

export interface ComboboxOption {
  value: string;
  label: string;
  /** Shown at the end of the row: "GMT+5:30". */
  detail?: string;
  /** Other words that find it. */
  keywords?: readonly string[];
  /** The heading it stands under. Options of one group come one after another. */
  group?: string;
}

export interface ComboboxProps extends FieldControlProps {
  /** A function is called when the list opens, for a long list that is slow to make. */
  options: readonly ComboboxOption[] | (() => readonly ComboboxOption[]);
  /** "" when nothing is chosen. */
  value: string;
  onValueChange: (value: string) => void;
  /** The chosen value in words; needed when `options` is a function. */
  valueLabel?: string;
  /** Shown on the button while nothing is chosen. */
  placeholder: string;
  /** Names the search box and the list. */
  searchLabel: string;
  emptyText: string;
  /** Offers "nothing chosen" as the first row, in these words. */
  clearLabel?: string;
  disabled?: boolean;
  className?: string;
}

const CLEAR = "ce-combobox:clear";

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Every word typed has to be in the option's words; one that starts a word
 * ranks first. The value itself counts only when it is typed like one
 * ("Europe/London"), so "india" does not find `Indian/Mauritius`.
 */
export function matchOption(value: string, search: string, keywords: readonly string[] = []) {
  const words = /[/_]/.test(search) ? [value, ...keywords] : keywords;
  const text = ` ${plain(words.join(" ")).replace(/[/_,()-]+/g, " ")}`;
  const typed = plain(search)
    .split(/[\s/_,()-]+/)
    .filter((word) => word !== "");
  if (!typed.every((word) => text.includes(word))) return 0;
  return typed.every((word) => text.includes(` ${word}`)) ? 1 : 0.5;
}

function groupsOf(options: readonly ComboboxOption[]) {
  const groups = new Map<string, ComboboxOption[]>();
  for (const option of options) {
    const name = option.group ?? "";
    const group = groups.get(name);
    if (group === undefined) groups.set(name, [option]);
    else group.push(option);
  }
  return [...groups];
}

function Options({
  options,
  value,
  clearLabel,
  onPick,
}: Pick<ComboboxProps, "options" | "value" | "clearLabel"> & { onPick: (value: string) => void }) {
  const [listed] = useState(() => (typeof options === "function" ? options() : options));
  const clear =
    clearLabel === undefined ? null : (
      <CommandGroup>
        <CommandItem
          value={CLEAR}
          keywords={[clearLabel]}
          onSelect={() => {
            onPick("");
          }}
        >
          <Mark shown={value === ""} />
          {clearLabel}
        </CommandItem>
      </CommandGroup>
    );
  const groups = groupsOf(listed).map(([name, group]) => (
    <CommandGroup key={name} {...(name === "" ? {} : { heading: name })}>
      {group.map((option) => (
        <CommandItem
          key={option.value}
          value={option.value}
          keywords={[option.label, ...(option.keywords ?? [])]}
          onSelect={() => {
            onPick(option.value);
          }}
        >
          <Mark shown={option.value === value} />
          <span>{option.label}</span>
          {option.detail === undefined ? null : (
            <span className="ce-ui-combobox__detail">{option.detail}</span>
          )}
        </CommandItem>
      ))}
    </CommandGroup>
  ));
  return (
    <>
      {clear}
      {groups}
    </>
  );
}

function Mark({ shown }: { shown: boolean }) {
  return <span className="ce-ui-menu-indicator">{shown ? <Icon name="done" /> : null}</span>;
}

export function Combobox(props: ComboboxProps) {
  const { options, value, onValueChange, placeholder, searchLabel, emptyText } = props;
  const { valueLabel, clearLabel, disabled, className, ...control } = props;
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const label =
    valueLabel ??
    (typeof options === "function"
      ? value
      : (options.find((option) => option.value === value)?.label ?? value));
  return (
    // Modal, so its list scrolls and takes the keyboard inside a dialog too.
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          data-slot="combobox"
          id={control.id}
          aria-describedby={control["aria-describedby"]}
          aria-invalid={control["aria-invalid"]}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? contentId : undefined}
          disabled={disabled}
          className={cn("ce-select ce-ui-select-trigger", className)}
          {...(value === "" ? { "data-placeholder": "" } : {})}
        >
          <span className="ce-ui-combobox__value">{value === "" ? placeholder : label}</span>
          <Icon name="openMenu" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        id={contentId}
        align="start"
        aria-label={searchLabel}
        className="ce-ui-combobox"
      >
        <Command
          label={searchLabel}
          filter={matchOption}
          {...(value === "" ? {} : { defaultValue: value })}
        >
          <CommandInput placeholder={searchLabel} />
          <CommandList label={searchLabel}>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <Options
              options={options}
              value={value}
              onPick={(picked) => {
                onValueChange(picked);
                setOpen(false);
              }}
              {...(clearLabel === undefined ? {} : { clearLabel })}
            />
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
