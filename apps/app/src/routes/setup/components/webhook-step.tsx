/**
 * Step 4: BuildBase's webhook signing secret, so workspace and member changes
 * reach this instance (F-012, CR-027). Only an instance admin with a recent
 * sign-in may save it; it goes to the vault and only its masked form returns.
 */
import { Button, Field, Input, Notice } from "@ce/ui";
import { suw } from "./messages.ts";
import { useWebhookSecretForm, WEBHOOK_PATH } from "./webhook-secret.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface WebhookStepProps {
  apiBaseUrl: string;
  onSaved: () => void;
}

export function WebhookStep({ apiBaseUrl, onSaved }: WebhookStepProps) {
  const { save, secret, setSecret, onSubmit, ready } = useWebhookSecretForm(onSaved);

  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-labelledby="setup-webhook-title">
      <h2 id="setup-webhook-title" className="ui-title">
        {suw("setup.webhook.title")}
      </h2>
      <p className="ui-body">
        {suw("setup.webhook.text", { url: `${apiBaseUrl}${WEBHOOK_PATH}` })}
      </p>
      <Field label={suw("setup.webhook.label")} hint={suw("setup.webhook.hint")}>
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
        <Notice tone="neutral" title={suw("setup.webhook.savedTitle")} role="status">
          {suw("setup.webhook.savedText", { masked: save.data.secret.masked })}
        </Notice>
      )}
      <ApiProblem area="setup" error={save.error} />
      <div className="ce-app-form__actions">
        <Button busy={save.isPending} type="submit" variant="primary" disabled={!ready}>
          {save.isPending ? suw("setup.webhook.busy") : suw("setup.webhook.action")}
        </Button>
      </div>
    </form>
  );
}
