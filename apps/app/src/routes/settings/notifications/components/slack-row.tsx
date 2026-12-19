/**
 * The workspace's Slack incoming webhook (F-031, AC-F031-3; CR-058): interested
 * replies in shared mailboxes are posted to one channel. The URL is a secret:
 * it is entered in a side sheet, kept in the vault and only ever shown
 * masked; saving and removing it need a recent sign-in, which the API asks
 * for when it is too old.
 */
import { Button, Field, Input, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { ntw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import { SETTINGS_UPDATE, useHolds } from "../../../../lib/access.ts";
import { useSlack, useSlackChanges } from "../queries.ts";

const FORM_ID = "slack-webhook-form";

function WebhookSheet({
  save,
  onClose,
}: {
  save: ReturnType<typeof useSlackChanges>["save"];
  onClose: () => void;
}) {
  const [url, setUrl] = useState("");
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (url.trim() === "") return;
    save.mutate(
      { body: { url: url.trim() } },
      {
        onSuccess: () => {
          toast(ntw("slack.saved"));
          onClose();
        },
      },
    );
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={ntw("slack.dialogTitle")}
        description={ntw("slack.dialogText")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button
              busy={save.isPending}
              type="submit"
              form={FORM_ID}
              variant="primary"
              disabled={save.isPending || url.trim() === ""}
            >
              {ntw("slack.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          <Field label={ntw("slack.label")} hint={ntw("slack.hint")}>
            <Input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
              }}
            />
          </Field>
          <ApiProblem area="slack" error={save.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function SlackSettings() {
  const slack = useSlack();
  const changes = useSlackChanges();
  const [editing, setEditing] = useState(false);
  // Members see whether it is set; Owners and Admins change it (settings.update).
  const mayUpdate = useHolds(SETTINGS_UPDATE) !== false;
  const masked = slack.data?.masked ?? null;
  const text = slack.isError
    ? ntw("slack.unavailable")
    : masked === null
      ? ntw("slack.off")
      : ntw("slack.on", { masked });
  return (
    <section className="ce-app-settings" aria-label={ntw("settings.notify.heading")}>
      <h2 className="ui-title">{ntw("settings.notify.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={ntw("slack.title")}
          text={text}
          action={
            mayUpdate ? (
              <span className="ce-app-form__actions">
                {masked === null ? null : (
                  <Button
                    variant="quiet"
                    disabled={changes.remove.isPending}
                    onClick={() => {
                      changes.remove.mutate({}, { onSuccess: () => toast(ntw("slack.removed")) });
                    }}
                  >
                    {ntw("slack.remove")}
                  </Button>
                )}
                <Button
                  disabled={slack.isPending || slack.isError}
                  onClick={() => {
                    setEditing(true);
                  }}
                >
                  {masked === null ? ntw("slack.add") : ntw("slack.change")}
                </Button>
              </span>
            ) : null
          }
        />
      </ul>
      <ApiProblem area="slack" error={changes.remove.error} />
      {editing ? (
        <WebhookSheet
          save={changes.save}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </section>
  );
}
