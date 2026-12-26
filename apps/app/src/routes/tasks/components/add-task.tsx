/** Adding a task (CR-185): its type says what the agent does and returns; the rest is about this one. */
import { Button, CheckboxField, Field, Loading, Notice, Sheet, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useTaskChanges, useTaskTypes, type Task, type TaskType } from "../queries.ts";
import { Choose } from "./choose.tsx";
import { endOfDay } from "./due.ts";
import { tkw } from "./messages.ts";
import { TaskFields, type TaskWords } from "./task-fields.tsx";

const NOTHING = { title: "", details: "", due: "" } as const;

const IF_FAILS = ["ask_person", "go_on", "cancel"] as const;
type IfFails = (typeof IF_FAILS)[number];

interface AddProps {
  /** The task the new one waits for; none for a task that can start now. */
  after?: Pick<Task, "id" | "title"> | undefined;
  onClose: () => void;
}

function AddForm({ types, after, onClose }: AddProps & { types: readonly TaskType[] }) {
  const { create } = useTaskChanges();
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const type = types.find((each) => each.id === typeId);
  const [words, setWords] = useState<Partial<TaskWords>>({});
  const [forProspect, setForProspect] = useState(false);
  const [ifItFails, setIfItFails] = useState<IfFails>("ask_person");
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
          waitsFor: after === undefined ? undefined : { taskIds: [after.id], ifItFails },
        },
      },
      {
        onSuccess: ({ existing }) => {
          toast(
            tkw(
              existing
                ? "form.existing"
                : after === undefined
                  ? "form.created"
                  : "form.createdAfter",
            ),
          );
          onClose();
        },
      },
    );
  };
  if (types.length === 0) return <Notice tone="caution">{tkw("form.noTypes")}</Notice>;
  return (
    <form onSubmit={submit} className="ce-task__form" aria-label={tkw("form.add")}>
      <p className="ui-small">
        {after === undefined ? tkw("form.addText") : tkw("form.afterText", { task: after.title })}
      </p>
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
      {after === undefined ? null : (
        <Field label={tkw("form.ifItFails")} hint={tkw("form.ifItFailsHint")}>
          {(wiring) => (
            <Choose
              wiring={wiring}
              value={ifItFails}
              options={IF_FAILS.map((each) => ({ value: each, label: tkw(`form.fails.${each}`) }))}
              onChange={(value) => {
                setIfItFails(IF_FAILS.find((each) => each === value) ?? "ask_person");
              }}
            />
          )}
        </Field>
      )}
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

/** The form with the types it offers. */
export function AddTaskForm(props: AddProps) {
  const types = useTaskTypes();
  if (types.isPending) return <Loading shape="list" label={tkw("loading")} />;
  if (types.isLoadingError) return <ApiProblem area="tasks" error={types.error} />;
  // Tasks about replies are added when a reply arrives, never by hand.
  const offered = types.data.items.filter((type) => type.on && type.addable);
  return <AddForm types={offered} {...props} />;
}

export function AddTask({ onClose }: { onClose: () => void }) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent title={tkw("form.add")} closeLabel={tkw("close")} className="ce-task">
        <AddTaskForm onClose={onClose} />
      </SheetContent>
    </Sheet>
  );
}
