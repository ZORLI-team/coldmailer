/**
 * Writing a task type (CR-185): what the agent does, what it brings back
 * and the rules around it. All of it is the workspace's to change; saving
 * makes a new version, and tasks in progress keep theirs.
 */
import {
  TASK_DETAILS_MAX_CHARACTERS,
  TASK_FIELDS_MAX,
  TASK_HOLD_MAX_MINUTES,
  TASK_LABEL_MAX_CHARACTERS,
  TASK_NOTE_MAX_CHARACTERS,
  TASK_TOOLS_MAX,
} from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, Notice, Textarea } from "@ce/ui";
import { useEffect, useState, type SyntheticEvent } from "react";
import { ApiProblem, type ProblemError } from "../../../../components/problem/api-problem.tsx";
import { UnsavedGuard } from "../../../../components/unsaved/unsaved-guard.tsx";
import { useUnsavedDraft } from "../../../../components/unsaved/use-unsaved-draft.ts";
import { Choose } from "../../../tasks/components/choose.tsx";
import { newField, readDraft, wholeNumber, type TypeContent, type TypeDraft } from "./draft.ts";
import { FieldEditor, Words } from "./field-editor.tsx";
import { ttw } from "./messages.ts";

type Change = (change: Partial<TypeDraft>) => void;
interface PartProps {
  draft: TypeDraft;
  tried: boolean;
  /** Fields the product acts on: their kind and choices stay. */
  needed: readonly string[];
  change: Change;
}

const APPROVALS = ["always", "if_shared", "never"] as const;
const PRIORITIES = ["urgent", "high", "normal", "low"] as const;

function What({ draft, tried, change }: PartProps) {
  const needed = (text: string) => (tried && text.trim() === "" ? ttw("needed") : undefined);
  return (
    <section className="ce-task-type__part" aria-label={ttw("group.what")}>
      <h2 className="ui-title">{ttw("group.what")}</h2>
      <Field label={ttw("name")} hint={ttw("nameHint")} error={needed(draft.name)}>
        <Input
          value={draft.name}
          maxLength={TASK_LABEL_MAX_CHARACTERS}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
        />
      </Field>
      <Field label={ttw("description")} hint={ttw("descriptionHint")}>
        <Input
          value={draft.description}
          maxLength={TASK_NOTE_MAX_CHARACTERS}
          onChange={(event) => {
            change({ description: event.target.value });
          }}
        />
      </Field>
      <Field label={ttw("guide")} hint={ttw("guideHint")} error={needed(draft.guide)}>
        <Textarea
          rows={8}
          value={draft.guide}
          maxLength={TASK_DETAILS_MAX_CHARACTERS}
          onChange={(event) => {
            change({ guide: event.target.value });
          }}
        />
      </Field>
    </section>
  );
}

function Fields({ draft, tried, needed, change }: PartProps) {
  const { fields } = draft;
  return (
    <section className="ce-task-type__part" aria-label={ttw("group.fields")}>
      <h2 className="ui-title">{ttw("group.fields")}</h2>
      <p className="ui-small">{ttw("group.fieldsText")}</p>
      {fields.map((field, at) => (
        <FieldEditor
          key={field.key}
          field={field}
          number={at + 1}
          tried={tried}
          fixed={needed.includes(field.name)}
          onChange={(next) => {
            change({
              fields: fields.map((each) => (each === field ? { ...each, ...next } : each)),
            });
          }}
          onUp={
            at === 0
              ? null
              : () => {
                  const moved = fields.filter((each) => each !== field);
                  change({ fields: moved.toSpliced(at - 1, 0, field) });
                }
          }
          onRemove={
            fields.length === 1 || needed.includes(field.name)
              ? null
              : () => {
                  change({ fields: fields.filter((each) => each !== field) });
                }
          }
        />
      ))}
      {fields.length >= TASK_FIELDS_MAX ? null : (
        <div>
          <Button
            onClick={() => {
              change({ fields: [...fields, newField()] });
            }}
          >
            {ttw("field.add")}
          </Button>
        </div>
      )}
    </section>
  );
}

function Rules({ draft, tried, change }: PartProps) {
  const max = TASK_HOLD_MAX_MINUTES;
  const wrongHold = tried && wholeNumber(draft.holdMinutes, max) === null;
  return (
    <section className="ce-task-type__part" aria-label={ttw("group.rules")}>
      <h2 className="ui-title">{ttw("group.rules")}</h2>
      <Field label={ttw("approval")}>
        {(wiring) => (
          <Choose
            wiring={wiring}
            value={draft.approval}
            options={APPROVALS.map((value) => ({ value, label: ttw(`approval.${value}`) }))}
            onChange={(approval) => {
              change({ approval });
            }}
          />
        )}
      </Field>
      <Words
        label={ttw("tools")}
        hint={ttw("toolsHint")}
        values={draft.tools}
        most={TASK_TOOLS_MAX}
        onChange={(tools) => {
          change({ tools: [...tools] });
        }}
      />
      <div className="ce-settings__fields">
        <Field label={ttw("priority")}>
          {(wiring) => (
            <Choose
              wiring={wiring}
              value={draft.priority}
              options={PRIORITIES.map((value) => ({ value, label: ttw(`priority.${value}`) }))}
              onChange={(priority) => {
                change({ priority });
              }}
            />
          )}
        </Field>
        <Field
          label={ttw("hold")}
          hint={ttw("holdHint", { max })}
          error={wrongHold ? ttw("holdError", { max }) : undefined}
        >
          <Input
            inputMode="numeric"
            value={draft.holdMinutes}
            onChange={(event) => {
              change({ holdMinutes: event.target.value });
            }}
          />
        </Field>
      </div>
      <CheckboxField
        label={`${ttw("paid")}. ${ttw("paidText")}`}
        checked={draft.paid}
        onCheckedChange={(checked) => {
          change({ paid: checked === true });
        }}
      />
      <CheckboxField
        label={ttw("small")}
        checked={draft.small}
        onCheckedChange={(checked) => {
          change({ small: checked === true });
        }}
      />
    </section>
  );
}

export interface TypeFormProps {
  first: TypeDraft;
  needed?: readonly string[];
  /** The button's words. */
  action: string;
  busy: boolean;
  error: ProblemError | null;
  onSave: (content: TypeContent) => void;
  /** Told whether something here is not saved yet. */
  onDirty?: (dirty: boolean) => void;
}

export function TypeForm(props: TypeFormProps) {
  const { first, needed = [], action, busy, error, onSave, onDirty } = props;
  const [draft, setDraft] = useState(first);
  const [tried, setTried] = useState(false);
  const unsaved = useUnsavedDraft(draft, first, error);
  const { dirty } = unsaved;
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  const content = readDraft(draft);
  const part: PartProps = {
    draft,
    tried,
    needed,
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
      <What {...part} />
      <Fields {...part} />
      <Rules {...part} />
      <ApiProblem area="tasks" error={error} />
      {tried && content === null ? (
        <Notice tone="caution" role="alert">
          {ttw("check")}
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
