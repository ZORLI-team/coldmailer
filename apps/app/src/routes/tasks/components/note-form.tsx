/** The note a decision carries to the next agent (CR-185): what to change, why not, or what it asked. */
import { TASK_NOTE_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, CheckboxField, Field, Textarea } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { tkw, type TasksWord } from "./messages.ts";

export interface NoteFormProps {
  word: TasksWord;
  required: boolean;
  /** The button's words: the decision itself. */
  action: string;
  busy: boolean;
  /** Whether the note may join the type's guide, for every task from now on. */
  mayTeach: boolean;
  onSend: (note: string | undefined, always: boolean) => void;
  onBack: () => void;
}

export function NoteForm(props: NoteFormProps) {
  const { word, required, action, busy, mayTeach, onSend, onBack } = props;
  const [always, setAlways] = useState(false);
  const [note, setNote] = useState("");
  const said = note.trim();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (required && said === "") return;
    onSend(said === "" ? undefined : said, always);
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
      {mayTeach ? (
        <CheckboxField
          label={tkw("note.always")}
          checked={always}
          onCheckedChange={(checked) => {
            setAlways(checked === true);
          }}
        />
      ) : null}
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
