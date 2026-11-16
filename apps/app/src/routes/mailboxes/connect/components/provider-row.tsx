/**
 * One way to connect through OAuth (Google or Microsoft): the provider app to
 * sign in through, picked by name when the workspace may use several
 * (AC-F017-3), and the button that sends the person to the provider's
 * sign-in page. Says why when no app is set up or this server has no
 * adapter for the provider yet.
 */
import { Button, Icon } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { t } from "../../../../messages/index.ts";
import type { ConnectOptions, OAuthProvider, Visibility } from "../queries.ts";
import { useStartOAuth } from "../queries.ts";
import { Choice } from "./choice.tsx";
import { openSignIn } from "./open-sign-in.ts";
import { Problem } from "./problem.tsx";

export interface ProviderRowProps {
  provider: OAuthProvider;
  options: ConnectOptions;
  visibility: Visibility;
}

const WORDS = {
  google: {
    title: "mailboxConnect.google.title",
    text: "mailboxConnect.google.text",
    action: "mailboxConnect.google.action",
    name: "mailboxConnect.provider.google",
  },
  microsoft: {
    title: "mailboxConnect.microsoft.title",
    text: "mailboxConnect.microsoft.text",
    action: "mailboxConnect.microsoft.action",
    name: "mailboxConnect.provider.microsoft",
  },
} as const;

export function ProviderRow({ provider, options, visibility }: ProviderRowProps) {
  const apps = options.apps.filter((app) => app.provider === provider);
  const [chosen, setChosen] = useState<string | null>(null);
  const start = useStartOAuth();
  const words = WORDS[provider];
  const appId = chosen ?? apps[0]?.id ?? null;
  const available = options.available[provider];
  const name = t(words.name);

  const note = !available ? (
    <span className="ui-small">{t("mailboxConnect.unavailable", { provider: name })}</span>
  ) : apps.length === 0 ? (
    <span className="ui-small">
      {t("mailboxConnect.noApp", { provider: name })}{" "}
      <Link to="/settings/provider-apps">{t("mailboxConnect.noAppLink")}</Link>
    </span>
  ) : null;

  return (
    <li className="ce-app-settings__row">
      <Icon name="mailboxes" />
      <div className="ce-app-settings__text">
        <span className="ce-app-settings__title">{t(words.title)}</span>
        <span className="ui-small">{t(words.text)}</span>
        {note}
        {available && apps.length > 1 ? (
          <Choice
            label={t("mailboxConnect.app")}
            value={appId ?? ""}
            options={apps.map((app) => ({
              value: app.id,
              label:
                app.scope === "instance"
                  ? t("mailboxConnect.app.instance", { name: app.name })
                  : app.name,
            }))}
            onChange={setChosen}
          />
        ) : null}
        <Problem error={start.error} />
      </div>
      <Button
        variant="primary"
        disabled={!available || appId === null || start.isPending || start.isSuccess}
        onClick={() => {
          if (appId === null) return;
          start.mutate(
            { body: { providerAppId: appId, visibility } },
            {
              onSuccess: (answer) => {
                openSignIn(answer.authorizationUrl);
              },
            },
          );
        }}
      >
        {start.isPending || start.isSuccess ? t("mailboxConnect.redirecting") : t(words.action)}
      </Button>
    </li>
  );
}
