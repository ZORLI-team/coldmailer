/** The note a decision carries to the next agent (CR-185): what to change, why not, or what it asked. */
import { TASK_NOTE_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, Field, Textarea } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { tkw, type TasksWord } from "./messages.ts";

export interface NoteFormProps {
  word: TasksWord;
  required: boolean;
  /** The button's words: the decision itself. */
  action: string;
  busy: boolean;
  onSend: (note: string | undefined) => void;
  onBack: () => void;
}

export function NoteForm({ word, required, action, busy, onSend, onBack }: NoteFormProps) {
  const [note, setNote] = useState("");
  const said = note.trim();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (required && said === "") return;
    onSend(said === "" ? undefined : said);
  };
  return (
    <form onSubmit={submit} className="ce-task__form" aria-label={action}>
      <Field label={tkw(word)} hint={tkw(required ? "note.required" : "note.optional")}>
        <Textarea
          value={note}
          rows={4}
          maxLength={TASK_NOTE_MAX_CHARACTERS}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </Field>
      <div className="ce-task__buttons">
        <Button onClick={onBack} disabled={busy}>
          {tkw("back")}
        </Button>
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={busy || (required && said === "")}
        >
          {action}
        </Button>
      </div>
    </form>
  );
}
