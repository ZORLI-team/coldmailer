/** A person's words about a group of first emails (CR-185): what is wrong, or what to change. */
import { TASK_NOTE_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, Field, Textarea } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { rw } from "../messages.ts";

export interface ReasonFormProps {
  label: string;
  hint: string;
  /** The button's words: what sending does. */
  action: string;
  start?: string;
  busy: boolean;
  onSend: (note: string) => void;
  onBack?: () => void;
}

export function ReasonForm(props: ReasonFormProps) {
  const { label, hint, action, start = "", busy, onSend, onBack } = props;
  const [note, setNote] = useState(start);
  const said = note.trim();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (said !== "") onSend(said);
  };
  return (
    <form onSubmit={submit} aria-label={action}>
      <Field label={label} hint={hint}>
        <Textarea
          value={note}
          rows={3}
          maxLength={TASK_NOTE_MAX_CHARACTERS}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </Field>
      <Button type="submit" busy={busy} disabled={busy || said === ""}>
        {action}
      </Button>
      {onBack === undefined ? null : <Button onClick={onBack}>{rw("group.cancel")}</Button>}
    </form>
  );
}
