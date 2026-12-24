/** Adding a task (CR-185): its type says what the agent does and returns; the rest is about this one. */
import { Button, CheckboxField, Field, Loading, Notice, Sheet, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useTaskChanges, useTaskTypes, type TaskType } from "../queries.ts";
import { Choose } from "./choose.tsx";
import { endOfDay } from "./due.ts";
import { tkw } from "./messages.ts";
import { TaskFields, type TaskWords } from "./task-fields.tsx";

const NOTHING = { title: "", details: "", due: "" } as const;

function AddForm({ types, onClose }: { types: readonly TaskType[]; onClose: () => void }) {
  const { create } = useTaskChanges();
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const type = types.find((each) => each.id === typeId);
  const [words, setWords] = useState<Partial<TaskWords>>({});
  const [forProspect, setForProspect] = useState(false);
  // The type's own priority until the person picks one.
  const all: TaskWords = { ...NOTHING, priority: type?.priority ?? "normal", ...words };
  const title = all.title.trim();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (title === "" || typeId === "") return;
    create.mutate(
      {
        body: {
          type: typeId,
          title,
          details: all.details,
          priority: words.priority,
          dueAt: endOfDay(all.due) ?? undefined,
          forProspect: forProspect ? true : undefined,
        },
      },
      {
        onSuccess: ({ existing }) => {
          toast(tkw(existing ? "form.existing" : "form.created"));
          onClose();
        },
      },
    );
  };
  if (types.length === 0) return <Notice tone="caution">{tkw("form.noTypes")}</Notice>;
  return (
    <form onSubmit={submit} className="ce-task__form" aria-label={tkw("form.add")}>
      <p className="ui-small">{tkw("form.addText")}</p>
      <ApiProblem area="tasks" error={create.error} />
      <Field label={tkw("form.type")} hint={type?.description ?? tkw("form.typeHint")}>
        {(wiring) => (
          <Choose
            wiring={wiring}
            value={typeId}
            options={types.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={setTypeId}
          />
        )}
      </Field>
      <TaskFields
        words={all}
        onChange={(change) => {
          setWords({ ...words, ...change });
        }}
      />
      {type?.approval === "always" ? null : (
        <CheckboxField
          label={tkw("form.forProspect")}
          checked={forProspect}
          onCheckedChange={(checked) => {
            setForProspect(checked === true);
          }}
        />
      )}
      <div className="ce-task__buttons">
        <Button
          type="submit"
          variant="primary"
          busy={create.isPending}
          disabled={create.isPending || title === ""}
        >
          {tkw("form.create")}
        </Button>
      </div>
    </form>
  );
}

export function AddTask({ onClose }: { onClose: () => void }) {
  const types = useTaskTypes();
  let body;
  if (types.isPending) body = <Loading shape="list" label={tkw("loading")} />;
  else if (types.isError) body = <ApiProblem area="tasks" error={types.error} />;
  else body = <AddForm types={types.data.items.filter((type) => type.on)} onClose={onClose} />;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent title={tkw("form.add")} closeLabel={tkw("close")} className="ce-task">
        {body}
      </SheetContent>
    </Sheet>
  );
}
