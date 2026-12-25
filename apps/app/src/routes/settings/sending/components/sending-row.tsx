/**
 * The workspace's sending rules (CR-139), from the `sending` settings
 * section: the daily cap per mailbox, the warm-up ramp, the gap between
 * sends, the bounces that pause a mailbox, and how long a first email
 * may be. Members see them; Owners and Admins change them (settings.update),
 * within any limit the instance sets (`setting.over_limit`).
 */
import { BOUNCE_PAUSE_MIN_HIGHEST, BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { Button, Field, Input, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import {
  RULE_KEYS,
  SENDING_SECTION,
  rulesOf,
  useSaveSendingRules,
  useSendingRules,
  type SendingRules,
} from "../queries.ts";
import { snw, type SendingWord } from "./messages.ts";

const FORM_ID = "sending-rules-form";
/** The bounce rate is stored as a share and shown as a percentage. */
const PERCENT = 100;

const LABELS: Readonly<Record<keyof SendingRules, SendingWord>> = {
  dailyCap: "sending.dailyCap",
  rampStartPerDay: "sending.rampStart",
  rampStepPerDay: "sending.rampStep",
  spacingMinSeconds: "sending.spacingMin",
  spacingMaxSeconds: "sending.spacingMax",
  bouncePauseRate: "sending.bounceRate",
  bouncePauseMin: "sending.bounceMin",
  firstEmailMaxWords: "sending.maxWords",
  firstEmailMaxLinks: "sending.maxLinks",
};

const HINTS: Readonly<Partial<Record<keyof SendingRules, SendingWord>>> = {
  dailyCap: "sending.dailyCapHint",
  bouncePauseMin: "sending.bounceMinHint",
};

const LEAST_ONE: ReadonlySet<keyof SendingRules> = new Set([
  "dailyCap",
  "rampStartPerDay",
  "bouncePauseMin",
]);

const MOST: Readonly<Partial<Record<keyof SendingRules, number>>> = {
  bouncePauseRate: PERCENT,
  bouncePauseMin: BOUNCE_PAUSE_MIN_HIGHEST,
};

type Draft = Record<keyof SendingRules, string>;

const shown = (key: keyof SendingRules, value: number) =>
  key === "bouncePauseRate"
    ? String(Math.round(value * PERCENT * PERCENT) / PERCENT)
    : String(value);

function summaryOf(rules: SendingRules): string {
  return snw("sending.summary", {
    cap: rules.dailyCap,
    start: rules.rampStartPerDay,
    step: rules.rampStepPerDay,
    min: rules.spacingMinSeconds,
    max: rules.spacingMaxSeconds,
    rate: shown("bouncePauseRate", rules.bouncePauseRate),
    bounces: rules.bouncePauseMin,
  });
}

function draftOf(rules: SendingRules): Draft {
  const draft = {} as Draft;
  for (const key of RULE_KEYS) draft[key] = shown(key, rules[key]);
  return draft;
}

function valueOf(draft: Draft): SendingRules {
  const rules = {} as SendingRules;
  for (const key of RULE_KEYS) {
    const number = Number(draft[key]);
    rules[key] = key === "bouncePauseRate" ? number / PERCENT : number;
  }
  return rules;
}

function RulesSheet(props: { rules: SendingRules; version: number; onClose: () => void }) {
  const save = useSaveSendingRules();
  const [draft, setDraft] = useState<Draft>(draftOf(props.rules));
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      {
        path: { section: SENDING_SECTION },
        body: { value: { ...valueOf(draft) }, version: props.version },
      },
      {
        onSuccess: () => {
          toast(snw("sending.saved"));
          props.onClose();
        },
      },
    );
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <SheetContent
        title={snw("sending.dialogTitle")}
        description={snw("sending.dialogText")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button busy={save.isPending} type="submit" form={FORM_ID} variant="primary">
              {snw("sending.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          {RULE_KEYS.map((key) => {
            const hint = HINTS[key];
            return (
              <Field
                key={key}
                label={snw(LABELS[key])}
                hint={
                  hint === undefined ? undefined : snw(hint, { days: BOUNCE_PAUSE_WINDOW_DAYS })
                }
              >
                <Input
                  type="number"
                  inputMode={key === "bouncePauseRate" ? "decimal" : "numeric"}
                  min={LEAST_ONE.has(key) ? 1 : 0}
                  max={MOST[key]}
                  step={key === "bouncePauseRate" ? "any" : 1}
                  required
                  value={draft[key]}
                  onChange={(event) => {
                    setDraft({ ...draft, [key]: event.target.value });
                  }}
                />
              </Field>
            );
          })}
          <ApiProblem area="sending" error={save.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function SendingSettings() {
  const setting = useSendingRules();
  const [editing, setEditing] = useState(false);
  const mayUpdate = useHolds(SETTINGS_UPDATE) !== false;
  const rules = setting.data === undefined ? null : rulesOf(setting.data.setting.value);
  const text =
    setting.isError || (setting.data !== undefined && rules === null)
      ? snw("sending.unavailable")
      : rules === null
        ? t("app.loading")
        : summaryOf(rules);
  return (
    <section className="ce-app-settings" aria-label={snw("sending.heading")}>
      <h2 className="ui-title">{snw("sending.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={snw("sending.title")}
          text={text}
          action={
            mayUpdate ? (
              <Button
                disabled={rules === null}
                onClick={() => {
                  setEditing(true);
                }}
              >
                {snw("sending.edit")}
              </Button>
            ) : null
          }
        />
      </ul>
      {editing && rules !== null && setting.data !== undefined ? (
        <RulesSheet
          rules={rules}
          version={setting.data.setting.version}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </section>
  );
}
