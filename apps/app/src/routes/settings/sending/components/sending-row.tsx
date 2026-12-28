/**
 * The workspace's sending rules (CR-139), from the `sending` settings
 * section: the daily cap per mailbox, the warm-up ramp, the gap between
 * sends, the bounces that pause a mailbox, and how long a first email
 * may be. Members see them; Owners and Admins change them (settings.update),
 * within the server's limits, which instance admins see and change under
 * them (CR-244).
 */
import { useReadSession } from "@ce/client";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { Button } from "@ce/ui";
import { useState } from "react";
import { useHolds } from "../../../../lib/access.ts";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import {
  limitsOf,
  rulesOf,
  useSaveSendingRules,
  useSaveServerRules,
  useSendingRules,
  useServerRules,
  type SendingRules,
} from "../queries.ts";
import { snw, type SendingWord } from "./messages.ts";
import { RulesSheet, shownRule } from "./rules-sheet.tsx";

function summaryOf(rules: SendingRules, words: SendingWord): string {
  return snw(words, {
    cap: rules.dailyCap,
    start: rules.rampStartPerDay,
    step: rules.rampStepPerDay,
    min: rules.spacingMinSeconds,
    max: rules.spacingMaxSeconds,
    rate: shownRule("bouncePauseRate", rules.bouncePauseRate),
    bounces: rules.bouncePauseMin,
  });
}

interface RowWords {
  readonly title: SendingWord;
  readonly summary: SendingWord;
  readonly text: SendingWord;
  readonly action: SendingWord;
}

const WORKSPACE_WORDS: RowWords = {
  title: "sending.title",
  summary: "sending.summary",
  text: "sending.dialogText",
  action: "sending.edit",
};
const SERVER_WORDS: RowWords = {
  title: "sending.serverTitle",
  summary: "sending.serverSummary",
  text: "sending.serverText",
  action: "sending.serverEdit",
};

/** One of the two rows: what the rules are now, and the form to change them. */
function RulesRow(props: {
  setting: ReturnType<typeof useSendingRules>;
  save: ReturnType<typeof useSaveSendingRules> | ReturnType<typeof useSaveServerRules>;
  mayUpdate: boolean;
  words: RowWords;
}) {
  const { setting, save, mayUpdate, words } = props;
  const [editing, setEditing] = useState(false);
  const rules = setting.data === undefined ? null : rulesOf(setting.data.setting.value);
  const text =
    setting.isError || (setting.data !== undefined && rules === null)
      ? snw("sending.unavailable")
      : rules === null
        ? t("app.loading")
        : summaryOf(rules, words.summary);
  return (
    <>
      <SettingsRow
        title={snw(words.title)}
        text={text}
        action={
          mayUpdate ? (
            <Button
              disabled={rules === null}
              onClick={() => {
                setEditing(true);
              }}
            >
              {snw(words.action)}
            </Button>
          ) : null
        }
      />
      {editing && rules !== null && setting.data !== undefined ? (
        <RulesSheet
          title={snw(words.title)}
          text={snw(words.text)}
          rules={rules}
          version={setting.data.setting.version}
          limits={limitsOf(setting.data.setting)}
          save={save}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </>
  );
}

/** The limits every workspace stays within; instance admins only. */
function ServerRules() {
  const setting = useServerRules();
  const save = useSaveServerRules();
  return <RulesRow setting={setting} save={save} mayUpdate words={SERVER_WORDS} />;
}

export function SendingSettings() {
  const setting = useSendingRules();
  const save = useSaveSendingRules();
  const session = useReadSession();
  const mayUpdate = useHolds(SETTINGS_UPDATE) !== false;
  return (
    <section className="ce-app-settings" aria-label={snw("sending.heading")}>
      <h2 className="ui-title">{snw("sending.heading")}</h2>
      <ul className="ce-app-settings__list">
        <RulesRow setting={setting} save={save} mayUpdate={mayUpdate} words={WORKSPACE_WORDS} />
        {session.data?.session.instanceAdmin === true ? <ServerRules /> : null}
      </ul>
    </section>
  );
}
