/**
 * One task beside the list (CR-185): why it stands where it does, what the
 * agent brought back with its sources, what it was asked, its history, and
 * the decisions a person can take. A decision that carries a note, writing
 * the result and editing replace the buttons until they are done.
 */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Loading,
  Sheet,
  SheetContent,
  StatusChip,
  toast,
} from "@ce/ui";
import { useState } from "react";
import { DRAFTS_APPROVE, OFFERS_UPDATE } from "@ce/core/permissions";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import {
  useTask,
  useTaskChanges,
  type TaskAction,
  type TaskChanges,
  type TaskDetail,
} from "../queries.ts";
import { AddTaskForm } from "./add-task.tsx";
import { choicesFor, NOTES, type Choice, type TaskStep } from "./actions.ts";
import { EditForm } from "./edit-form.tsx";
import { FinishForm } from "./finish-form.tsx";
import { chipOf, whyOf, type PersonName } from "./labels.ts";
import { tkw } from "./messages.ts";
import { NoteForm } from "./note-form.tsx";
import { Suggestion } from "./suggestion.tsx";
import { TaskAbout } from "./task-about.tsx";
import { TaskHistory } from "./task-history.tsx";
import { TaskResult } from "./task-result.tsx";

/** The steps that go on in the open task; after the others it closes. */
const STAYS: readonly TaskAction[] = ["do_it_myself"];
/** The steps whose note may hold for every task of the type. */
const TEACHES: readonly TaskStep[] = ["ask_changes", "reject"];

function Buttons({
  task,
  onStep,
  busy,
}: {
  task: TaskDetail;
  onStep: (choice: Choice) => void;
  busy: boolean;
}) {
  const edits = useHolds(OFFERS_UPDATE) !== false;
  const { primary, secondary, more } = choicesFor(task);
  const rest = more.filter(({ step }) => (step !== "edit" && step !== "follow") || edits);
  const button = (choice: Choice | null, variant: "primary" | "secondary") =>
    choice === null ? null : (
      <Button
        variant={variant}
        disabled={busy}
        onClick={() => {
          onStep(choice);
        }}
      >
        {tkw(choice.label)}
      </Button>
    );
  return (
    <>
      {rest.length === 0 ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="quiet" disabled={busy}>
              {tkw("action.more")}
              <Icon name="openMenu" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {rest.map((choice) => (
              <DropdownMenuItem
                key={choice.step}
                danger={choice.step === "reject" || choice.step === "cancel"}
                onSelect={() => {
                  onStep(choice);
                }}
              >
                {tkw(choice.label)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {button(secondary, "secondary")}
      {button(primary, "primary")}
    </>
  );
}

function Body({ task, nameOf }: { task: TaskDetail; nameOf: PersonName }) {
  const chip = chipOf(task);
  return (
    <>
      <div className="ce-task__state">
        <StatusChip tone={chip.tone}>{tkw(chip.label)}</StatusChip>
        <p>{whyOf(task, nameOf)}</p>
      </div>
      <section aria-label={tkw("result")}>
        <h3 className="ui-label">{tkw("result")}</h3>
        {task.suggestion === null ? (
          <TaskResult task={task} />
        ) : (
          <Suggestion task={task} suggestion={task.suggestion} />
        )}
      </section>
      <TaskAbout task={task} />
      <section aria-label={tkw("history")}>
        <h3 className="ui-label">{tkw("history")}</h3>
        <TaskHistory task={task} nameOf={nameOf} />
      </section>
    </>
  );
}

interface OpenTaskProps {
  task: TaskDetail;
  nameOf: PersonName;
  onClose: () => void;
}

/** What is open in the sheet: the task, or the step the person is taking. */
function useSteps(task: TaskDetail, changes: TaskChanges, onClose: () => void) {
  const [open, setOpen] = useState<Choice | null>(null);
  const { decide, edit, finish } = changes;
  const back = () => {
    setOpen(null);
  };
  const send = (action: TaskAction, note?: string, always = false) => {
    decide.mutate(
      {
        path: { taskId: task.id },
        body: { action, version: task.version, note, ...(always ? { always } : {}) },
      },
      {
        onSuccess: () => {
          toast(tkw(`done.${action}`));
          if (STAYS.includes(action)) back();
          else onClose();
        },
      },
    );
  };
  const start = (choice: Choice) => {
    for (const change of [decide, edit, finish]) change.reset();
    const step: TaskStep = choice.step;
    if (step === "finish" || step === "edit" || step === "follow" || NOTES[step] !== undefined)
      setOpen(choice);
    else send(step);
  };
  return { open, back, send, start };
}

function OpenTask({ task, nameOf, onClose }: OpenTaskProps) {
  const changes = useTaskChanges();
  const decides = useHolds(DRAFTS_APPROVE);
  const teaches = useHolds(OFFERS_UPDATE) === true;
  const { open, back, send, start } = useSteps(task, changes, onClose);
  const step = open?.step;
  const note = step === undefined ? undefined : NOTES[step];

  if (step === "finish")
    return (
      <FinishForm
        task={task}
        finish={changes.finish}
        onBack={back}
        onDone={() => {
          toast(tkw("finish.done"));
          onClose();
        }}
      />
    );
  if (step === "edit")
    return (
      <EditForm
        task={task}
        edit={changes.edit}
        onBack={back}
        onDone={() => {
          toast(tkw("form.saved"));
          back();
        }}
      />
    );
  if (step === "follow")
    return (
      <>
        <Button variant="quiet" onClick={back}>
          {tkw("back")}
        </Button>
        <AddTaskForm after={task} onClose={back} />
      </>
    );
  return (
    <>
      <div className="ce-task__body">
        <Body task={task} nameOf={nameOf} />
      </div>
      <div className="ce-task__foot">
        <ApiProblem area="tasks" error={changes.decide.error} />
        {decides === false ? <p className="ui-small">{tkw("readOnly")}</p> : null}
        {open !== null && note !== undefined && step !== undefined ? (
          <NoteForm
            key={step}
            {...note}
            action={tkw(open.label)}
            busy={changes.decide.isPending}
            onBack={back}
            mayTeach={teaches && TEACHES.includes(step) && task.suggestion === null}
            onSend={(said, always) => {
              send(step, said, always);
            }}
          />
        ) : decides === false ? null : (
          <div className="ce-task__buttons">
            <Buttons task={task} onStep={start} busy={changes.decide.isPending} />
          </div>
        )}
      </div>
    </>
  );
}

export interface TaskSheetProps {
  id: string;
  nameOf: PersonName;
  onClose: () => void;
}

export function TaskSheet({ id, nameOf, onClose }: TaskSheetProps) {
  const task = useTask(id);
  let body;
  if (task.isPending) body = <Loading shape="list" label={tkw("sheet.loading")} />;
  // A task that was read stays open when reading it again fails.
  else if (task.data === undefined) body = <ApiProblem area="tasks" error={task.error} />;
  else body = <OpenTask task={task.data} nameOf={nameOf} onClose={onClose} />;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={task.data?.title ?? tkw("sheet.title")}
        closeLabel={tkw("close")}
        className="ce-task"
      >
        {body}
      </SheetContent>
    </Sheet>
  );
}
