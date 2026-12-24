/** Who reads and answers replies (CR-185): the workspace's agents as tasks, or the built-in AI. */
import {
  TASK_ANSWER_REPLY_HOURS as LATE_HOURS,
  TASK_HOLDING_REPLY_MAX_CHARACTERS,
} from "@ce/core/constants";
import { Button, Field, Switch, Textarea, toast } from "@ce/ui";
import { useState } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { SETTINGS_UPDATE, useHolds } from "../../../../lib/access.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import { useAgentReplies } from "../queries.ts";
import { ttw } from "./messages.ts";

function HoldingReply({
  text,
  busy,
  onSave,
}: {
  text: string;
  busy: boolean;
  onSave: (text: string | null) => void;
}) {
  const [words, setWords] = useState(text);
  const next = words.trim();
  return (
    <form
      className="ce-app-form"
      aria-label={ttw("holding.label")}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(next === "" ? null : next);
      }}
    >
      <Field label={ttw("holding.label")} hint={ttw("holding.hint", { hours: LATE_HOURS })}>
        <Textarea
          rows={4}
          value={words}
          maxLength={TASK_HOLDING_REPLY_MAX_CHARACTERS}
          onChange={(event) => {
            setWords(event.target.value);
          }}
        />
      </Field>
      <div>
        <Button type="submit" busy={busy} disabled={busy || next === text}>
          {ttw("holding.save")}
        </Button>
      </div>
    </form>
  );
}

export function ReplyWork() {
  const { on, holdingReply, error, saving, change } = useAgentReplies();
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
                    change({ replies: next }, () => {
                      toast(ttw(next ? "replies.switchedOn" : "replies.switchedOff"));
                    });
                  }}
                />
              ) : null
            }
          />
        </ul>
      )}
      {on === true && mayChange ? (
        <HoldingReply
          // Another person's text takes the place of the one that was open.
          key={holdingReply}
          text={holdingReply}
          busy={saving}
          onSave={(text) => {
            change({ holdingReply: text }, () => {
              toast(ttw(text === null ? "holding.removed" : "holding.saved"));
            });
          }}
        />
      ) : null}
    </section>
  );
}
