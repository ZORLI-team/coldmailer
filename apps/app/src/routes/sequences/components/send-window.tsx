/**
 * The workspace's send window (AC-F032-1), from the `send_window` settings
 * section: the days and hours steps leave, in each prospect's time zone,
 * with a form to change it (Owners and Admins: `settings.update`).
 */
import { Button, Field, FilterPill, Input, Loading, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { t } from "../../../messages/index.ts";
import { sqw, type SequencesWord } from "./messages.ts";
import { SEND_WINDOW_SECTION, useSendWindow, type SequenceChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
type Day = (typeof DAYS)[number];
const DAY_LABEL: Readonly<Record<Day, SequencesWord>> = {
  mon: "sequences.day.mon",
  tue: "sequences.day.tue",
  wed: "sequences.day.wed",
  thu: "sequences.day.thu",
  fri: "sequences.day.fri",
  sat: "sequences.day.sat",
  sun: "sequences.day.sun",
};

/** What a day's pill shows. */
const DAY_SHORT: Readonly<Record<Day, SequencesWord>> = {
  mon: "sequences.dayShort.mon",
  tue: "sequences.dayShort.tue",
  wed: "sequences.dayShort.wed",
  thu: "sequences.dayShort.thu",
  fri: "sequences.dayShort.fri",
  sat: "sequences.dayShort.sat",
  sun: "sequences.dayShort.sun",
};

interface Window {
  days: readonly Day[];
  start: string;
  end: string;
}

function windowOf(value: Record<string, unknown>): Window {
  const days = Array.isArray(value["days"])
    ? DAYS.filter((day) => (value["days"] as unknown[]).includes(day))
    : [];
  return {
    days,
    start: typeof value["start"] === "string" ? value["start"] : "",
    end: typeof value["end"] === "string" ? value["end"] : "",
  };
}

/** "Monday to Friday" for a run of days, else the days listed. */
function daysText(days: readonly Day[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  if (first === undefined || last === undefined) return "";
  const run = DAYS.slice(DAYS.indexOf(first), DAYS.indexOf(last) + 1);
  if (days.length > 2 && run.length === days.length)
    return sqw("sequences.window.range", { from: sqw(DAY_LABEL[first]), to: sqw(DAY_LABEL[last]) });
  return days.map((day) => sqw(DAY_LABEL[day])).join(", ");
}

export function SendWindow({ save }: { save: SequenceChanges["saveWindow"] }) {
  const setting = useSendWindow();
  const [editing, setEditing] = useState<Window | null>(null);
  const may = useHolds(SETTINGS_UPDATE) !== false;
  if (setting.isPending) return <Loading shape="row" label={t("app.loading")} />;
  if (setting.isLoadingError) return <ApiProblem area="sequences" error={setting.error} />;
  const current = windowOf(setting.data.setting.value);
  const summary = sqw("sequences.window.text", {
    days: daysText(current.days),
    start: current.start,
    end: current.end,
  });
  if (editing === null)
    return (
      <div className="ce-sequence__rule">
        <span className="ce-step__title">{sqw("sequences.window.heading")}</span>
        <span>{summary}</span>
        {may ? (
          <div>
            <Button
              variant="quiet"
              onClick={() => {
                save.reset();
                setEditing(current);
              }}
            >
              {sqw("sequences.window.change")}
            </Button>
          </div>
        ) : (
          <span className="ui-small">{sqw("sequences.rules.settingsOnly")}</span>
        )}
      </div>
    );
  // Both are "HH:MM", so they compare as text.
  const endsFirst = editing.start !== "" && editing.end !== "" && editing.end <= editing.start;
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (endsFirst) return;
    save.mutate(
      {
        path: { section: SEND_WINDOW_SECTION },
        body: { value: { ...editing }, version: setting.data.setting.version },
      },
      {
        onSuccess: () => {
          setEditing(null);
          toast(sqw("sequences.window.saved"));
        },
      },
    );
  };
  return (
    <form
      className="ce-app-form ce-sequence__rule"
      aria-label={sqw("sequences.window.heading")}
      onSubmit={onSubmit}
    >
      <fieldset className="ce-sequence__days-set">
        <legend className="ce-step__title">{sqw("sequences.window.days")}</legend>
        {DAYS.map((day) => {
          const on = editing.days.includes(day);
          return (
            <FilterPill
              key={day}
              className="ce-sequence__day"
              pressed={on}
              onClick={() => {
                const days = DAYS.filter((each) =>
                  each === day ? !on : editing.days.includes(each),
                );
                setEditing({ ...editing, days });
              }}
            >
              {sqw(DAY_SHORT[day])}
            </FilterPill>
          );
        })}
      </fieldset>
      <div className="ce-sequence__hours">
        <Field label={sqw("sequences.window.start")}>
          <Input
            type="time"
            value={editing.start}
            onChange={(event) => {
              setEditing({ ...editing, start: event.target.value });
            }}
          />
        </Field>
        <Field
          label={sqw("sequences.window.end")}
          error={endsFirst ? sqw("sequences.window.endFirst") : undefined}
        >
          <Input
            type="time"
            value={editing.end}
            onChange={(event) => {
              setEditing({ ...editing, end: event.target.value });
            }}
          />
        </Field>
      </div>
      <span className="ce-field__hint">{sqw("sequences.window.timeHint")}</span>
      <div className="ce-app-form__actions">
        <Button
          busy={save.isPending}
          type="submit"
          variant="primary"
          disabled={save.isPending || editing.days.length === 0 || endsFirst}
        >
          {sqw("sequences.window.save")}
        </Button>
        <Button
          onClick={() => {
            setEditing(null);
          }}
        >
          {t("app.cancel")}
        </Button>
      </div>
      <ApiProblem area="sequences" error={save.error} />
    </form>
  );
}
