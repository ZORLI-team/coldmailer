/**
 * The checklist (CR-241): turning automatic approval on or off, the items
 * every email must meet whatever the workspace chooses, and the workspace's
 * own limits. The switch saves the limits as they stand in the form, so what
 * is on is what the screen shows.
 */
import {
  AUTO_APPROVE_PER_DAY_MAX,
  AUTO_APPROVE_READ_FIRST_MAX,
  AUTO_APPROVE_READ_FIRST_MIN,
  FIT_SCORE_MAX,
} from "@ce/core/constants";
import { Button, CheckboxField, Field, Icon, Input, Switch } from "@ce/ui";
import { useRef, useState } from "react";
import { UnsavedGuard } from "../../../../components/unsaved/unsaved-guard.tsx";
import type { AutoApproval, Choices } from "../queries.ts";
import { auw } from "./messages.ts";

const NUMBERS = [
  { key: "minScore", min: 0, max: FIT_SCORE_MAX },
  { key: "readFirst", min: AUTO_APPROVE_READ_FIRST_MIN, max: AUTO_APPROVE_READ_FIRST_MAX },
  { key: "perDay", min: 1, max: AUTO_APPROVE_PER_DAY_MAX },
] as const;
const ALWAYS = ["writing", "address", "campaign"] as const;

type Draft = Record<(typeof NUMBERS)[number]["key"], string> & { allowGuessed: boolean };

const draftOf = (saved: Choices): Draft => ({
  minScore: String(saved.minScore),
  readFirst: String(saved.readFirst),
  perDay: String(saved.perDay),
  allowGuessed: saved.allowGuessed,
});

const choicesOf = (draft: Draft, enabled: boolean): Choices => ({
  enabled,
  minScore: Number(draft.minScore),
  readFirst: Number(draft.readFirst),
  perDay: Number(draft.perDay),
  allowGuessed: draft.allowGuessed,
});

export interface ChecklistFormProps {
  saved: AutoApproval;
  busy: boolean;
  onSave: (next: Choices, said: string) => void;
}

function AlwaysChecked() {
  return (
    <section className="ce-app-settings" aria-label={auw("auto.always.heading")}>
      <h2 className="ui-title">{auw("auto.always.heading")}</h2>
      <p className="ui-body">{auw("auto.always.text")}</p>
      <ul className="ce-app-settings__list">
        {ALWAYS.map((item) => (
          <li key={item} className="ce-app-settings__row">
            <span className="ce-app-settings__text">
              <span className="ce-app-settings__title">{auw(`auto.always.${item}`)}</span>
              <span className="ui-small">{auw(`auto.always.${item}Text`)}</span>
            </span>
            <Icon name="verified" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ChecklistForm({ saved, busy, onSave }: ChecklistFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(() => draftOf(saved));
  const stored = draftOf(saved);
  const dirty = Object.entries(draft).some(([key, value]) => stored[key as keyof Draft] !== value);
  const turn = (enabled: boolean) => {
    const valid = form.current?.checkValidity() === true;
    // Turning off never waits for a number to be put right.
    if (!valid && enabled) form.current?.reportValidity();
    else
      onSave(
        choicesOf(valid ? draft : stored, enabled),
        auw(enabled ? "auto.turnedOn" : "auto.turnedOff"),
      );
  };
  return (
    <>
      <UnsavedGuard dirty={dirty && !busy} />
      <section className="ce-app-settings" aria-label={auw("auto.switch.heading")}>
        <h2 className="ui-title">{auw("auto.switch.heading")}</h2>
        <ul className="ce-app-settings__list">
          <li className="ce-app-settings__row">
            <span className="ce-app-settings__text">
              <span className="ce-app-settings__title">{auw("auto.switch.title")}</span>
              <span className="ui-small">
                {saved.enabled
                  ? auw("auto.switch.on", { today: saved.approvedToday, perDay: saved.perDay })
                  : auw("auto.switch.off")}
              </span>
            </span>
            <Switch
              label={auw("auto.switch.label")}
              checked={saved.enabled}
              disabled={busy}
              onCheckedChange={turn}
            />
          </li>
        </ul>
      </section>
      <AlwaysChecked />
      <section className="ce-app-settings" aria-label={auw("auto.choices.heading")}>
        <h2 className="ui-title">{auw("auto.choices.heading")}</h2>
        <p className="ui-body">{auw("auto.choices.text")}</p>
        <form
          ref={form}
          className="ce-app-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(choicesOf(draft, saved.enabled), auw("auto.saved"));
          }}
        >
          {NUMBERS.map(({ key, min, max }) => (
            <Field key={key} label={auw(`auto.${key}`)} hint={auw(`auto.${key}Hint`, { min, max })}>
              <Input
                type="number"
                inputMode="numeric"
                min={min}
                max={max}
                step={1}
                required
                value={draft[key]}
                onChange={(event) => {
                  setDraft({ ...draft, [key]: event.target.value });
                }}
              />
            </Field>
          ))}
          <CheckboxField
            label={auw("auto.allowGuessed")}
            checked={draft.allowGuessed}
            onCheckedChange={(checked) => {
              setDraft({ ...draft, allowGuessed: checked === true });
            }}
          />
          <p className="ui-small">{auw("auto.allowGuessedHint")}</p>
          <div className="ce-app-form__actions">
            <Button type="submit" busy={busy} disabled={!dirty}>
              {auw("auto.save")}
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}
