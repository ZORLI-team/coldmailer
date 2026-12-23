/**
 * A list of short values in the persona editor (titles, industries, places,
 * keywords, pages) as tags with suggestions (CR-174), up to
 * PERSONA_LIST_ITEMS_MAX. Sentences (signals, pains, reasons to skip) keep
 * one line each in `lines-field.tsx`.
 */
import { PERSONA_LIST_ITEMS_MAX, PERSONA_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Field } from "@ce/ui";
import { TagInput } from "@ce/ui/patterns";
import { pew, type PersonasWord } from "./messages.ts";

export interface TagsFieldProps {
  /** The field's name. */
  legend: PersonasWord;
  /** What to type, shown while the list is empty. */
  example: PersonasWord;
  /** The part's own heading already says it, so it is read out but not drawn. */
  legendHidden?: boolean;
  values: readonly string[];
  suggestions?: readonly string[];
  onChange: (values: readonly string[]) => void;
}

const written = (values: readonly string[]) => values.filter((value) => value.trim() !== "");

export function TagsField(props: TagsFieldProps) {
  const { legend, example, legendHidden = false, values, suggestions, onChange } = props;
  const input = (
    <TagInput
      {...(legendHidden ? { "aria-label": pew(legend) } : {})}
      values={written(values)}
      onChange={(next) => {
        // The draft keeps one empty line for an empty list (`draft.ts`), so undoing a change is no change.
        onChange(next.length === 0 ? [""] : next);
      }}
      suggestions={suggestions ?? []}
      placeholder={pew(example)}
      removeLabel={(value) => pew("personas.tags.remove", { value })}
      addLabel={(text) => pew("personas.tags.add", { text })}
      suggestionsLabel={pew("personas.tags.suggestions")}
      maxItems={PERSONA_LIST_ITEMS_MAX}
      maxLength={PERSONA_TEXT_MAX_CHARACTERS}
    />
  );
  return legendHidden ? input : <Field label={pew(legend)}>{input}</Field>;
}
