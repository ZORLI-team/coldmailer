/** One step of a rule (CR-185): the task it adds, who does it and what it waits for. */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { TASK_DETAILS_MAX_CHARACTERS, TASK_LABEL_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, Textarea } from "@ce/ui";
import { useTeamMembers } from "../../../../lib/team-members.ts";
import { Choose } from "../../../tasks/components/choose.tsx";
import type { TaskType } from "../../../tasks/queries.ts";
import type { StepDraft } from "./draft.ts";
import { trw } from "./messages.ts";
import { Picks } from "./picks.tsx";

const ANY_AGENT = "agent";

export interface StepEditorProps {
  step: StepDraft;
  /** From 0. */
  at: number;
  /** The steps before it. */
  before: readonly StepDraft[];
  types: readonly TaskType[];
  /** Whether the person tried to save, so what is missing is marked. */
  tried: boolean;
  onChange: (change: Partial<StepDraft>) => void;
  onUp: (() => void) | null;
  onRemove: (() => void) | null;
}

/** The types a rule can use: those a person can add, and the one it has, though it is off by now. */
const typesFor = (types: readonly TaskType[], current: string) =>
  types
    .filter(({ id, on, addable }) => id === current || (on && addable))
    .map(({ id, name, on }) => ({
      value: id,
      label: on ? name : trw("step.typeOff", { type: name }),
    }));

function Who({ step, onChange }: Pick<StepEditorProps, "step" | "onChange">) {
  const me = useSaaSAuth().user?.id;
  const team = useTeamMembers(true).data ?? [];
  const { userId } = step;
  const people = [
    ...(me === undefined ? [] : [{ value: me, label: trw("step.you") }]),
    ...team.map(({ id, name }) => ({ value: id, label: name })),
  ];
  const known = userId === null || people.some(({ value }) => value === userId);
  return (
    <Field label={trw("step.who")}>
      {(wiring) => (
        <Choose
          wiring={wiring}
          value={userId ?? ANY_AGENT}
          options={[
            { value: ANY_AGENT, label: trw("step.anyAgent") },
            ...people,
            ...(known ? [] : [{ value: userId, label: trw("step.someone") }]),
          ]}
          onChange={(value) => {
            onChange({ userId: value === ANY_AGENT ? null : value });
          }}
        />
      )}
    </Field>
  );
}

function Head({ at, onUp, onRemove }: Pick<StepEditorProps, "at" | "onUp" | "onRemove">) {
  const number = at + 1;
  return (
    <div className="ce-task-type__head">
      <span className="ui-label">{trw("step.heading", { number })}</span>
      <span className="ce-task-type__moves">
        {onUp === null ? null : (
          <Button
            size="sm"
            variant="quiet"
            aria-label={trw("step.upOne", { number })}
            onClick={onUp}
          >
            {trw("step.up")}
          </Button>
        )}
        {onRemove === null ? null : (
          <Button
            size="sm"
            variant="quiet"
            aria-label={trw("step.removeOne", { number })}
            onClick={onRemove}
          >
            {trw("step.remove")}
          </Button>
        )}
      </span>
    </div>
  );
}

export function StepEditor(props: StepEditorProps) {
  const { step, at, before, types, tried, onChange } = props;
  const number = at + 1;
  const type = types.find(({ id }) => id === step.typeId);
  const needed = (text: string) => (tried && text.trim() === "" ? trw("needed") : undefined);
  return (
    <fieldset
      className="ce-task-type__field"
      aria-label={
        step.title === ""
          ? trw("step.heading", { number })
          : trw("step.group", { number, title: step.title })
      }
    >
      <Head {...props} />
      <div className="ce-settings__fields">
        <Field
          label={trw("step.type")}
          hint={type?.description ?? trw("step.typeHint")}
          error={needed(step.typeId)}
        >
          {(wiring) => (
            <Choose
              wiring={wiring}
              value={step.typeId}
              options={typesFor(types, step.typeId)}
              onChange={(typeId) => {
                onChange({ typeId });
              }}
            />
          )}
        </Field>
        <Who step={step} onChange={onChange} />
      </div>
      <Field label={trw("step.title")} error={needed(step.title)}>
        <Input
          value={step.title}
          maxLength={TASK_LABEL_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ title: event.target.value });
          }}
        />
      </Field>
      <Field label={trw("step.details")}>
        <Textarea
          rows={4}
          value={step.details}
          maxLength={TASK_DETAILS_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ details: event.target.value });
          }}
        />
      </Field>
      {before.length === 0 ? null : (
        <Picks
          label={trw("step.after")}
          options={before.map(({ key, title }, place) => ({
            value: key,
            label:
              title === ""
                ? trw("step.heading", { number: place + 1 })
                : trw("step.group", { number: place + 1, title }),
          }))}
          picked={step.after}
          onChange={(after) => {
            onChange({ after });
          }}
        />
      )}
      {type?.approval === "always" ? null : (
        <CheckboxField
          label={trw("step.forProspect")}
          checked={step.forProspect}
          onCheckedChange={(checked) => {
            onChange({ forProspect: checked === true });
          }}
        />
      )}
    </fieldset>
  );
}
