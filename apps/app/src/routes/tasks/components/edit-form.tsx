/** Changing what an unfinished task says, or its place in the order (CR-185). */
import { Button } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useSeenVersion, type TaskChanges, type TaskDetail } from "../queries.ts";
import { dayOf, endOfDay } from "./due.ts";
import { tkw } from "./messages.ts";
import { TaskFields, type TaskWords } from "./task-fields.tsx";

export interface EditFormProps {
  task: TaskDetail;
  edit: TaskChanges["edit"];
  onDone: () => void;
  onBack: () => void;
}

export function EditForm({ task, edit, onDone, onBack }: EditFormProps) {
  const [first] = useState<TaskWords>(() => ({
    title: task.title,
    details: task.details,
    priority: task.priority,
    due: dayOf(task.dueAt),
  }));
  const [words, setWords] = useState(first);
  const version = useSeenVersion(task, edit.error);
  const title = words.title.trim();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (title === "") return;
    // Only what changed: a priority a person sets is no longer raised or lowered for them.
    edit.mutate(
      {
        path: { taskId: task.id },
        body: {
          version,
          title: title === first.title ? undefined : title,
          details: words.details === first.details ? undefined : words.details,
          priority: words.priority === first.priority ? undefined : words.priority,
          dueAt: words.due === first.due ? undefined : endOfDay(words.due),
        },
      },
      { onSuccess: onDone },
    );
  };
  return (
    <form onSubmit={submit} className="ce-task__form" aria-label={tkw("form.edit")}>
      <ApiProblem area="tasks" error={edit.error} />
      <TaskFields
        words={words}
        onChange={(change) => {
          setWords({ ...words, ...change });
        }}
      />
      <div className="ce-task__buttons">
        <Button onClick={onBack} disabled={edit.isPending}>
          {tkw("back")}
        </Button>
        <Button
          type="submit"
          variant="primary"
          busy={edit.isPending}
          disabled={edit.isPending || title === ""}
        >
          {tkw("form.save")}
        </Button>
      </div>
    </form>
  );
}
