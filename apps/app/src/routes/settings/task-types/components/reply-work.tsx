/** Who reads and answers replies (CR-185): the workspace's agents as tasks, or the built-in AI. */
import { Switch, toast } from "@ce/ui";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { SETTINGS_UPDATE, useHolds } from "../../../../lib/access.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import { useAgentReplies } from "../queries.ts";
import { ttw } from "./messages.ts";

export function ReplyWork() {
  const { on, error, saving, change } = useAgentReplies();
  const mayChange = useHolds(SETTINGS_UPDATE) === true;
  return (
    <section className="ce-app-settings" aria-label={ttw("replies.heading")}>
      <h2 className="ui-title">{ttw("replies.heading")}</h2>
      <ApiProblem area="tasks" error={error} />
      {on === undefined ? null : (
        <ul className="ce-app-settings__list">
          <SettingsRow
            title={ttw("replies.title")}
            text={ttw(on ? "replies.onText" : "replies.offText")}
            action={
              mayChange ? (
                <Switch
                  label={ttw("on")}
                  aria-label={ttw("onOne", { type: ttw("replies.title") })}
                  checked={on}
                  disabled={saving}
                  onCheckedChange={(next) => {
                    change(next, () => {
                      toast(ttw(next ? "replies.switchedOn" : "replies.switchedOff"));
                    });
                  }}
                />
              ) : null
            }
          />
        </ul>
      )}
    </section>
  );
}
