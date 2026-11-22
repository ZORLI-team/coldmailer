/**
 * Step 4: BuildBase's webhook signing secret, so workspace and member changes
 * reach this instance (F-012, CR-027). Only an instance admin with a recent
 * sign-in may save it; it goes to the vault and only its masked form returns.
 */
import { useSaveBuildBaseWebhookSecret } from "@ce/client";
import { Button, Field, Input, Notice } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface WebhookStepProps {
  apiBaseUrl: string;
  onSaved: () => void;
}

export function WebhookStep({ apiBaseUrl, onSaved }: WebhookStepProps) {
  const save = useSaveBuildBaseWebhookSecret();
  const [secret, setSecret] = useState("");

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const value = secret.trim();
    if (value === "") return;
    save.mutate(
      { body: { secret: value } },
      {
        onSuccess: () => {
          setSecret("");
          onSaved();
        },
      },
    );
  };

  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-labelledby="setup-webhook-title">
      <h2 id="setup-webhook-title" className="ui-title">
        {t("setup.webhook.title")}
      </h2>
      <p className="ui-body">
        {t("setup.webhook.text", { url: `${apiBaseUrl}/v1/webhooks/buildbase` })}
      </p>
      <Field label={t("setup.webhook.label")} hint={t("setup.webhook.hint")}>
        <Input
          type="password"
          autoComplete="off"
          value={secret}
          onChange={(event) => {
            setSecret(event.target.value);
          }}
        />
      </Field>
      {save.data === undefined ? null : (
        <Notice tone="neutral" title={t("setup.webhook.savedTitle")} role="status">
          {t("setup.webhook.savedText", { masked: save.data.secret.masked })}
        </Notice>
      )}
      <ApiProblem area="setup" error={save.error} />
      <div className="ce-app-form__actions">
        <Button type="submit" variant="primary" disabled={save.isPending || secret.trim() === ""}>
          {save.isPending ? t("setup.webhook.busy") : t("setup.webhook.action")}
        </Button>
      </div>
    </form>
  );
}
