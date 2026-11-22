/**
 * The workspace's send window (AC-F032-1), from the `send_window` settings
 * section: the days and hours steps leave, in each prospect's time zone,
 * with a form to change it (Owners and Admins: `settings.update`).
 */
import { Button, CheckboxField, Field, Input, Skeleton, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t, type MessageKey } from "../../../messages/index.ts";
import { SEND_WINDOW_SECTION, useSendWindow, type SequenceChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
type Day = (typeof DAYS)[number];
const DAY_LABEL: Readonly<Record<Day, MessageKey>> = {
  mon: "sequences.day.mon",
  tue: "sequences.day.tue",
  wed: "sequences.day.wed",
  thu: "sequences.day.thu",
  fri: "sequences.day.fri",
  sat: "sequences.day.sat",
  sun: "sequences.day.sun",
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
    return t("sequences.window.range", { from: t(DAY_LABEL[first]), to: t(DAY_LABEL[last]) });
  return days.map((day) => t(DAY_LABEL[day])).join(", ");
}

export function SendWindow({ save }: { save: SequenceChanges["saveWindow"] }) {
  const setting = useSendWindow();
  const [editing, setEditing] = useState<Window | null>(null);
  if (setting.isPending)
    return <Skeleton className="ce-app-skeleton--row" aria-label={t("app.loading")} />;
  if (setting.isError) return <ApiProblem area="sequences" error={setting.error} />;
  const current = windowOf(setting.data.setting.value);
  const summary = t("sequences.window.text", {
    days: daysText(current.days),
    start: current.start,
    end: current.end,
  });
  if (editing === null)
    return (
      <div className="ce-sequence__rule">
        <span className="ce-step__title">{t("sequences.window.heading")}</span>
        <span>{summary}</span>
        <div>
          <Button
            variant="quiet"
            onClick={() => {
              setEditing(current);
            }}
          >
            {t("sequences.window.change")}
          </Button>
        </div>
      </div>
    );
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      {
        path: { section: SEND_WINDOW_SECTION },
        body: { value: { ...editing }, version: setting.data.setting.version },
      },
      {
        onSuccess: () => {
          setEditing(null);
          toast(t("sequences.window.saved"));
        },
      },
    );
  };
  return (
    <form
      className="ce-app-form ce-sequence__rule"
      aria-label={t("sequences.window.heading")}
      onSubmit={onSubmit}
    >
      <fieldset className="ce-sequence__days-set">
        <legend className="ce-step__title">{t("sequences.window.days")}</legend>
        {DAYS.map((day) => (
          <CheckboxField
            key={day}
            label={t(DAY_LABEL[day])}
            checked={editing.days.includes(day)}
            onCheckedChange={(checked) => {
              const days =
                checked === true
                  ? DAYS.filter((each) => each === day || editing.days.includes(each))
                  : editing.days.filter((each) => each !== day);
              setEditing({ ...editing, days });
            }}
          />
        ))}
      </fieldset>
      <Field label={t("sequences.window.start")} hint={t("sequences.window.timeHint")}>
        <Input
          type="time"
          value={editing.start}
          onChange={(event) => {
            setEditing({ ...editing, start: event.target.value });
          }}
        />
      </Field>
      <Field label={t("sequences.window.end")}>
        <Input
          type="time"
          value={editing.end}
          onChange={(event) => {
            setEditing({ ...editing, end: event.target.value });
          }}
        />
      </Field>
      <div className="ce-app-form__actions">
        <Button
          type="submit"
          variant="primary"
          disabled={save.isPending || editing.days.length === 0}
        >
          {t("sequences.window.save")}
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
