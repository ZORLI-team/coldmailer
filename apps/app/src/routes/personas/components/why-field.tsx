/** The why note under each part of a persona (AC-F034-1): what the part rests on. */
import { PERSONA_WHY_MAX_CHARACTERS } from "@ce/core/constants";
import { Field, Textarea } from "@ce/ui";
import { pew } from "./messages.ts";

export function WhyField({ value, onChange }: { value: string; onChange: (why: string) => void }) {
  return (
    <Field label={pew("personas.editor.why")} hint={pew("personas.editor.whyHint")}>
      <Textarea
        rows={2}
        maxLength={PERSONA_WHY_MAX_CHARACTERS}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}
