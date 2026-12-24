/** What a person says about a task, when they add it and when they edit it (CR-185). */
import { TASK_DETAILS_MAX_CHARACTERS, TASK_LABEL_MAX_CHARACTERS } from "@ce/core/constants";
import { Field, Input, Textarea } from "@ce/ui";
import type { TaskPriority } from "../queries.ts";
import { Choose } from "./choose.tsx";
import { tkw } from "./messages.ts";

const PRIORITIES: readonly TaskPriority[] = ["top", "urgent", "high", "normal", "low"];

export interface TaskWords {
  readonly title: string;
  readonly details: string;
  readonly priority: TaskPriority;
  /** The due day, `2026-12-31`, or empty. */
  readonly due: string;
}

export function TaskFields({
  words,
  onChange,
}: {
  words: TaskWords;
  onChange: (change: Partial<TaskWords>) => void;
}) {
  return (
    <>
      <Field label={tkw("form.title")}>
        <Input
          value={words.title}
          maxLength={TASK_LABEL_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ title: event.target.value });
          }}
        />
      </Field>
      <Field label={tkw("form.details")} hint={tkw("form.detailsHint")}>
        <Textarea
          value={words.details}
          rows={5}
          maxLength={TASK_DETAILS_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ details: event.target.value });
          }}
        />
      </Field>
      <Field label={tkw("priority")}>
        {(wiring) => (
          <Choose
            wiring={wiring}
            value={words.priority}
            options={PRIORITIES.map((value) => ({ value, label: tkw(`priority.${value}`) }))}
            onChange={(priority) => {
              onChange({ priority });
            }}
          />
        )}
      </Field>
      <Field label={tkw("form.due")} hint={tkw("form.dueHint")}>
        <Input
          type="date"
          value={words.due}
          onChange={(event) => {
            onChange({ due: event.target.value });
          }}
        />
      </Field>
    </>
  );
}
