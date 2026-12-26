/**
 * Writing a rule (CR-185): when it starts, only if what, the tasks it adds
 * and its limits. Any agent can write one too; this is the same rule.
 */
import {
  TASK_LABEL_MAX_CHARACTERS,
  TASK_RULE_ANSWER_WAIT_MAX_HOURS,
  TASK_RULE_PER_DAY_MAX,
  TASK_RULE_STEPS_MAX,
  TASK_RULE_WAIT_MAX_DAYS,
} from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, Notice } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem, type ProblemError } from "../../../../components/problem/api-problem.tsx";
import { UnsavedGuard } from "../../../../components/unsaved/unsaved-guard.tsx";
import { useUnsavedDraft } from "../../../../components/unsaved/use-unsaved-draft.ts";
import { Choose } from "../../../tasks/components/choose.tsx";
import type { TaskType } from "../../../tasks/queries.ts";
import {
  newStep,
  numbersOf,
  readRule,
  RULE_STARTS,
  type RuleContent,
  type RuleDraft,
} from "./draft.ts";
import { trw } from "./messages.ts";
import { OnlyIf } from "./only-if.tsx";
import { StepEditor } from "./step-editor.tsx";

interface PartProps {
  draft: RuleDraft;
  tried: boolean;
  change: (change: Partial<RuleDraft>) => void;
}

function WholeNumber({
  label,
  hint,
  max,
  value,
  wrong,
  onChange,
}: {
  label: string;
  hint: string;
  max: number;
  value: string;
  wrong: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} hint={hint} error={wrong ? trw("wrongNumber", { max }) : undefined}>
      <Input
        inputMode="numeric"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

function When({ draft, tried, change }: PartProps) {
  const max = TASK_RULE_WAIT_MAX_DAYS;
  return (
    <section className="ce-task-type__part" aria-label={trw("group.when")}>
      <h2 className="ui-title">{trw("group.when")}</h2>
      <Field
        label={trw("name")}
        hint={trw("nameHint")}
        error={tried && draft.name.trim() === "" ? trw("needed") : undefined}
      >
        <Input
          value={draft.name}
          maxLength={TASK_LABEL_MAX_CHARACTERS}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
        />
      </Field>
      <div className="ce-settings__fields">
        <Field label={trw("start")}>
          {(wiring) => (
            <Choose
              wiring={wiring}
              value={draft.start}
              options={RULE_STARTS.map((value) => ({ value, label: trw(`start.${value}`) }))}
              onChange={(start) => {
                change({ start });
              }}
            />
          )}
        </Field>
        {draft.start === "no_answer" ? (
          <WholeNumber
            label={trw("waitDays")}
            hint={trw("waitDaysHint", { max })}
            max={max}
            value={draft.waitDays}
            wrong={tried && numbersOf(draft).waitDays === null}
            onChange={(waitDays) => {
              change({ waitDays });
            }}
          />
        ) : null}
      </div>
    </section>
  );
}

function Steps({ draft, tried, change, types }: PartProps & { types: readonly TaskType[] }) {
  const { steps } = draft;
  return (
    <section className="ce-task-type__part" aria-label={trw("group.do")}>
      <h2 className="ui-title">{trw("group.do")}</h2>
      <p className="ui-small">
        {trw("group.doText", {
          person: "{person}",
          company: "{company}",
          label: "{label}",
          date: "{date}",
        })}
      </p>
      {steps.map((step, at) => (
        <StepEditor
          key={step.key}
          step={step}
          at={at}
          before={steps.slice(0, at)}
          types={types}
          tried={tried}
          onChange={(next) => {
            change({ steps: steps.map((each) => (each === step ? { ...each, ...next } : each)) });
          }}
          onUp={
            at === 0
              ? null
              : () => {
                  const rest = steps.filter((each) => each !== step);
                  change({ steps: rest.toSpliced(at - 1, 0, step) });
                }
          }
          onRemove={
            steps.length === 1
              ? null
              : () => {
                  change({ steps: steps.filter((each) => each !== step) });
                }
          }
        />
      ))}
      {steps.length >= TASK_RULE_STEPS_MAX ? null : (
        <div>
          <Button
            onClick={() => {
              change({ steps: [...steps, newStep()] });
            }}
          >
            {trw("step.add")}
          </Button>
        </div>
      )}
    </section>
  );
}

function Limits({ draft, tried, change }: PartProps) {
  const numbers = numbersOf(draft);
  const most = TASK_RULE_ANSWER_WAIT_MAX_HOURS;
  return (
    <section className="ce-task-type__part" aria-label={trw("group.limits")}>
      <h2 className="ui-title">{trw("group.limits")}</h2>
      <CheckboxField
        label={trw("askFirst")}
        checked={draft.askFirst}
        onCheckedChange={(checked) => {
          change({ askFirst: checked === true });
        }}
      />
      {draft.start === "reply_labelled" ? (
        <CheckboxField
          label={trw("answerWaits")}
          checked={draft.answerWaits}
          onCheckedChange={(checked) => {
            change({ answerWaits: checked === true });
          }}
        />
      ) : null}
      <div className="ce-settings__fields">
        <WholeNumber
          label={trw("perDay")}
          hint={trw("perDayHint", { max: TASK_RULE_PER_DAY_MAX })}
          max={TASK_RULE_PER_DAY_MAX}
          value={draft.perDay}
          wrong={tried && numbers.perDay === null}
          onChange={(perDay) => {
            change({ perDay });
          }}
        />
        {draft.start === "reply_labelled" && draft.answerWaits ? (
          <WholeNumber
            label={trw("answerWaitsHours")}
            hint={trw("answerWaitsHoursHint", { max: most })}
            max={most}
            value={draft.answerWaitsHours}
            wrong={tried && numbers.answerWaitsHours === null}
            onChange={(answerWaitsHours) => {
              change({ answerWaitsHours });
            }}
          />
        ) : null}
      </div>
    </section>
  );
}

export interface RuleFormProps {
  first: RuleDraft;
  types: readonly TaskType[];
  /** The button's words. */
  action: string;
  busy: boolean;
  error: ProblemError | null;
  onSave: (content: RuleContent) => void;
}

export function RuleForm({ first, types, action, busy, error, onSave }: RuleFormProps) {
  const [draft, setDraft] = useState(first);
  const [tried, setTried] = useState(false);
  const unsaved = useUnsavedDraft(draft, first, error);
  const content = readRule(draft);
  const part: PartProps = {
    draft,
    tried,
    change: (next) => {
      setDraft((now) => ({ ...now, ...next }));
    },
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    if (content === null) return;
    unsaved.submit();
    onSave(content);
  };
  return (
    <form onSubmit={submit} className="ce-task-type" aria-label={action} noValidate>
      <UnsavedGuard dirty={unsaved.dirty} />
      <When {...part} />
      <OnlyIf {...part} />
      <Steps {...part} types={types} />
      <Limits {...part} />
      <ApiProblem area="tasks" error={error} />
      {tried && content === null ? (
        <Notice tone="caution" role="alert">
          {trw("check")}
        </Notice>
      ) : null}
      <div>
        <Button type="submit" variant="primary" busy={busy} disabled={busy}>
          {action}
        </Button>
      </div>
    </form>
  );
}
