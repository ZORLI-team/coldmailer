/**
 * Saving BuildBase's webhook signing secret (F-012), for the setup wizard and
 * Settings, Deployment: it goes to the vault, the field is emptied, and only
 * its masked form comes back.
 */
import { useSaveBuildBaseWebhookSecret } from "@ce/client";
import { useState, type SyntheticEvent } from "react";

/** Where BuildBase posts workspace and member changes, on this API. */
export const WEBHOOK_PATH = "/v1/webhooks/buildbase";

export function useWebhookSecretForm(onSaved: () => void) {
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
  return { save, secret, setSecret, onSubmit, ready: secret.trim() !== "" };
}
