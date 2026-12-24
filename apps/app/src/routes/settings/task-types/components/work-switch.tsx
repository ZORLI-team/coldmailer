/** The row that gives one kind of work to the workspace's agents, or back to the built-in AI (CR-185). */
import { Switch, toast } from "@ce/ui";
import { SettingsRow } from "../../components/settings-row.tsx";
import { ttw } from "./messages.ts";

export function WorkSwitch({
  work,
  on,
  busy,
  onChange,
}: {
  work: "replies" | "research";
  on: boolean;
  busy: boolean;
  /** Undefined for someone who may only look. */
  onChange: ((on: boolean, done: () => void) => void) | undefined;
}) {
  return (
    <SettingsRow
      title={ttw(`${work}.title`)}
      text={ttw(on ? `${work}.onText` : `${work}.offText`)}
      action={
        onChange === undefined ? null : (
          <Switch
            label={ttw("on")}
            aria-label={ttw("onOne", { type: ttw(`${work}.title`) })}
            checked={on}
            disabled={busy}
            onCheckedChange={(next) => {
              onChange(next, () => {
                toast(ttw(next ? `${work}.switchedOn` : `${work}.switchedOff`));
              });
            }}
          />
        )
      }
    />
  );
}
