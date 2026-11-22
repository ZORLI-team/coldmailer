/**
 * The workspace's Slack incoming webhook (F-031, AC-F031-3; CR-058): interested
 * replies in shared mailboxes are posted to one channel. The URL is a secret:
 * it is entered in a side sheet, kept in the vault and only ever shown
 * masked; saving and removing it need a recent sign-in, which the API asks
 * for when it is too old.
 */
import type { ApiError } from "@ce/client";
import { Button, Field, Input, Notice, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import { useSlack, useSlackChanges } from "../queries.ts";

const FORM_ID = "slack-webhook-form";

function Problem({ error }: { error: ApiError | null }) {
  if (error === null) return null;
  const message =
    error.code === "auth.forbidden"
      ? t("slack.forbidden")
      : error.code === "auth.recent_sign_in_required"
        ? t("slack.recentSignIn")
        : error.message;
  return (
    <Notice tone="caution" title={t("slack.problemTitle")} role="alert">
      {message}
    </Notice>
  );
}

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
          toast(t("slack.saved"));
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
        title={t("slack.dialogTitle")}
        description={t("slack.dialogText")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button
              type="submit"
              form={FORM_ID}
              variant="primary"
              disabled={save.isPending || url.trim() === ""}
            >
              {t("slack.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          <Field label={t("slack.label")} hint={t("slack.hint")}>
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
          <Problem error={save.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function SlackSettings() {
  const slack = useSlack();
  const changes = useSlackChanges();
  const [editing, setEditing] = useState(false);
  const masked = slack.data?.masked ?? null;
  const text = slack.isError
    ? t("slack.unavailable")
    : masked === null
      ? t("slack.off")
      : t("slack.on", { masked });
  return (
    <section className="ce-app-settings" aria-label={t("settings.notify.heading")}>
      <h2 className="ui-title">{t("settings.notify.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={t("slack.title")}
          text={text}
          action={
            <span className="ce-app-form__actions">
              {masked === null ? null : (
                <Button
                  variant="quiet"
                  disabled={changes.remove.isPending}
                  onClick={() => {
                    changes.remove.mutate({}, { onSuccess: () => toast(t("slack.removed")) });
                  }}
                >
                  {t("slack.remove")}
                </Button>
              )}
              <Button
                disabled={slack.isPending || slack.isError}
                onClick={() => {
                  setEditing(true);
                }}
              >
                {masked === null ? t("slack.add") : t("slack.change")}
              </Button>
            </span>
          }
        />
      </ul>
      <Problem error={changes.remove.error} />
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
