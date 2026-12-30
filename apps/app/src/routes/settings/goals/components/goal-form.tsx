/**
 * Writing a goal (CR-255): what we want and from whom, what counts as a win
 * and how it is checked, and the facts research keeps for later emails.
 */
import {
  GOAL_KEEPS_MAX,
  GOAL_NAME_MAX_CHARACTERS,
  GOAL_TEXT_MAX_CHARACTERS,
  GOAL_WINS_MAX,
} from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, Notice, Textarea } from "@ce/ui";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import type { GoalInput } from "../../../../components/goals/queries.ts";
import { ApiProblem, type ProblemError } from "../../../../components/problem/api-problem.tsx";
import { UnsavedGuard } from "../../../../components/unsaved/unsaved-guard.tsx";
import { useUnsavedDraft } from "../../../../components/unsaved/use-unsaved-draft.ts";
import { newKeep, newWin, readDraft, type GoalDraft } from "./draft.ts";
import { gow } from "./messages.ts";
import { KeepPart, missing, WinPart } from "./parts.tsx";

interface PartProps {
  draft: GoalDraft;
  tried: boolean;
  change: (change: Partial<GoalDraft>) => void;
}

function Group({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section className="ce-task-type__part" aria-label={title}>
      <h2 className="ui-title">{title}</h2>
      {text === undefined ? null : <p className="ui-small">{text}</p>}
      {children}
    </section>
  );
}

function What({ draft, tried, change }: PartProps) {
  return (
    <Group title={gow("group.what")}>
      <Field label={gow("name")} hint={gow("nameHint")} error={missing(tried, draft.name)}>
        <Input
          value={draft.name}
          maxLength={GOAL_NAME_MAX_CHARACTERS}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
        />
      </Field>
      {(["want", "lookFor"] as const).map((key) => (
        <Field
          key={key}
          label={gow(key)}
          hint={gow(`${key}Hint`)}
          error={missing(tried, draft[key])}
        >
          <Textarea
            rows={2}
            value={draft[key]}
            maxLength={GOAL_TEXT_MAX_CHARACTERS}
            onChange={(event) => {
              change({ [key]: event.target.value });
            }}
          />
        </Field>
      ))}
      <CheckboxField
        label={gow("sellsField")}
        checked={draft.sells}
        onCheckedChange={(checked) => {
          change({ sells: checked === true });
        }}
      />
    </Group>
  );
}

/** The items with one changed, or without it when `next` is null. */
const swap = <Item,>(items: readonly Item[], item: Item, next: Partial<Item> | null): Item[] =>
  items.flatMap((each) => (each !== item ? [each] : next === null ? [] : [{ ...each, ...next }]));

function Wins({ draft, tried, change }: PartProps) {
  const { wins } = draft;
  return (
    <Group title={gow("group.wins")} text={gow("group.winsText")}>
      {wins.map((win, at) => (
        <WinPart
          key={win.id}
          part={win}
          number={at + 1}
          tried={tried}
          onChange={(next) => {
            change({ wins: swap(wins, win, next) });
          }}
          onRemove={() => {
            change({ wins: swap(wins, win, null) });
          }}
        />
      ))}
      {wins.length >= GOAL_WINS_MAX ? null : (
        <div>
          <Button
            onClick={() => {
              change({ wins: [...wins, newWin()] });
            }}
          >
            {gow("win.add")}
          </Button>
        </div>
      )}
    </Group>
  );
}

function Keeps({ draft, tried, change }: PartProps) {
  const { keeps } = draft;
  return (
    <Group title={gow("group.keeps")} text={gow("group.keepsText")}>
      {keeps.map((keep, at) => (
        <KeepPart
          key={keep.id}
          part={keep}
          number={at + 1}
          tried={tried}
          onChange={(next) => {
            change({ keeps: swap(keeps, keep, next) });
          }}
          onRemove={() => {
            change({ keeps: swap(keeps, keep, null) });
          }}
        />
      ))}
      {keeps.length >= GOAL_KEEPS_MAX ? null : (
        <div>
          <Button
            onClick={() => {
              change({ keeps: [...keeps, newKeep()] });
            }}
          >
            {gow("keep.add")}
          </Button>
        </div>
      )}
    </Group>
  );
}

export interface GoalFormProps {
  first: GoalDraft;
  /** The button's words. */
  action: string;
  busy: boolean;
  error: ProblemError | null;
  onSave: (goal: GoalInput) => void;
}

export function GoalForm({ first, action, busy, error, onSave }: GoalFormProps) {
  const [draft, setDraft] = useState(first);
  const [tried, setTried] = useState(false);
  const unsaved = useUnsavedDraft(draft, first, error);
  const content = readDraft(draft);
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
      <What {...part} />
      <Wins {...part} />
      <Keeps {...part} />
      <ApiProblem area="offers" title={gow("problem")} error={error} />
      {tried && content === null ? (
        <Notice tone="caution" role="alert">
          {gow("check")}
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
