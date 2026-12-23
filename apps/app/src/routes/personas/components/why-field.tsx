/**
 * The why note under each part of a persona (AC-F034-1): what the part rests
 * on. An empty one folds to a button, so the page is as long as what it says
 * (CR-176); one the agent or an earlier version wrote shows open.
 */
import { PERSONA_WHY_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, Field, Icon, Textarea } from "@ce/ui";
import { useState } from "react";
import { pew } from "./messages.ts";

export function WhyField({ value, onChange }: { value: string; onChange: (why: string) => void }) {
  const [opened, setOpened] = useState(false);
  if (!opened && value === "")
    return (
      <div>
        <Button
          variant="quiet"
          onClick={() => {
            setOpened(true);
          }}
        >
          <Icon name="add" />
          {pew("personas.editor.whyAdd")}
        </Button>
      </div>
    );
  return (
    <Field label={pew("personas.editor.why")} hint={pew("personas.editor.whyHint")}>
      <Textarea
        rows={2}
        autoFocus={opened && value === ""}
        maxLength={PERSONA_WHY_MAX_CHARACTERS}
        value={value}
        onChange={(event) => {
          setOpened(true);
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}
