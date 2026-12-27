/**
 * One task beside the list (CR-185): why it stands where it does, what the
 * agent brought back with its sources, what it was asked, its history, and
 * the decisions a person can take. A decision that carries a note, writing
 * the result and editing replace the buttons until they are done. After a
 * decision the next task that needs a person opens, unless they chose to close (CR-237).
 */
import { Button, Loading, Sheet, SheetContent, StatusChip, toast } from "@ce/ui";
import { useState } from "react";
import { DRAFTS_APPROVE, OFFERS_UPDATE } from "@ce/core/permissions";
import { useAges } from "../../../lib/ages.ts";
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
import { NOTES, type Choice, type TaskStep } from "./actions.ts";
import { EditForm } from "./edit-form.tsx";
import { FinishForm } from "./finish-form.tsx";
import { chipOf, whyOf, type PersonName } from "./labels.ts";
import { tkw } from "./messages.ts";
import { useNextTask } from "./next-task.ts";
import { NoteForm } from "./note-form.tsx";
import { Suggestion } from "./suggestion.tsx";
import { TaskAbout } from "./task-about.tsx";
import { TaskButtons } from "./task-buttons.tsx";
import { TaskHistory } from "./task-history.tsx";
import { TaskResult } from "./task-result.tsx";

/** The steps that go on in the open task; after the others it closes. */
const STAYS: readonly TaskAction[] = ["do_it_myself"];
/** The steps whose note may hold for every task of the type. */
const TEACHES: readonly TaskStep[] = ["ask_changes", "reject"];

function Body({ task, nameOf }: { task: TaskDetail; nameOf: PersonName }) {
  const ages = useAges();
  const chip = chipOf(task);
  return (
    <>
      <div className="ce-task__state">
        <StatusChip tone={chip.tone}>{tkw(chip.label)}</StatusChip>
        <p>{whyOf(task, nameOf, ages)}</p>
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
  /** The type the list is narrowed to, which the next task is of too. */
  typeId: string | undefined;
  onClose: () => void;
  onOpen: (taskId: string) => void;
}

/** What is open in the sheet: the task, or the step the person is taking. */
function useSteps(
  task: TaskDetail,
  changes: TaskChanges,
  /** After a decision: on to the next task, or closed. */
  onDecided: (goOn: boolean) => void,
) {
  const [open, setOpen] = useState<Choice | null>(null);
  const { decide, edit, finish } = changes;
  const back = () => {
    setOpen(null);
  };
  const send = (
    action: TaskAction,
    { note, always = false, goOn = true }: { note?: string; always?: boolean; goOn?: boolean } = {},
  ) => {
    decide.mutate(
      {
        path: { taskId: task.id },
        body: { action, version: task.version, note, ...(always ? { always } : {}) },
      },
      {
        onSuccess: () => {
          toast(tkw(`done.${action}`));
          if (STAYS.includes(action)) back();
          else onDecided(goOn);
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

function OpenTask({ task, nameOf, typeId, onClose, onOpen }: OpenTaskProps) {
  const changes = useTaskChanges();
  const decides = useHolds(DRAFTS_APPROVE);
  const teaches = useHolds(OFFERS_UPDATE) === true;
  const next = useNextTask(task, typeId);
  const onDecided = (goOn: boolean) => {
    if (goOn && next !== null) onOpen(next);
    else onClose();
  };
  const { open, back, send, start } = useSteps(task, changes, onDecided);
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
          onDecided(true);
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
              send(step, { note: said, always });
            }}
          />
        ) : decides === false ? null : (
          <div className="ce-task__buttons">
            <TaskButtons
              task={task}
              onStep={start}
              onYes={
                next === null
                  ? null
                  : ({ step: yes }, goOn) => {
                      if (yes === "approve" || yes === "accept") send(yes, { goOn });
                    }
              }
              busy={changes.decide.isPending}
            />
          </div>
        )}
      </div>
    </>
  );
}

export interface TaskSheetProps {
  id: string;
  nameOf: PersonName;
  typeId: string | undefined;
  onClose: () => void;
  onOpen: (taskId: string) => void;
}

export function TaskSheet({ id, nameOf, typeId, onClose, onOpen }: TaskSheetProps) {
  const task = useTask(id);
  let body;
  if (task.isPending) body = <Loading shape="list" label={tkw("sheet.loading")} />;
  // A task that was read stays open when reading it again fails.
  else if (task.data === undefined) body = <ApiProblem area="tasks" error={task.error} />;
  else
    body = (
      <OpenTask
        key={task.data.id}
        task={task.data}
        nameOf={nameOf}
        typeId={typeId}
        onClose={onClose}
        onOpen={onOpen}
      />
    );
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
