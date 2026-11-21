/**
 * The connect a mailbox wizard's first question (T-093; board
 * MailboxWizard): where the mailbox lives. Google and Microsoft sign in
 * through a provider app (AC-F017-3), so each says why when none is set up
 * or this server has no adapter for it; any other host connects with SMTP
 * and IMAP.
 */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ChoiceCards, type CardOption } from "../../../../components/wizard/choice-cards.tsx";
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { t } from "../../../../messages/index.ts";
import type { ConnectOptions } from "../queries.ts";
import { mt } from "./messages.ts";
import type { Provider, StepId } from "./steps.ts";

const OAUTH = {
  google: {
    title: "mailboxConnect.google.title",
    text: "mailboxConnect.google.text",
    name: "mailboxConnect.provider.google",
  },
  microsoft: {
    title: "mailboxConnect.microsoft.title",
    text: "mailboxConnect.microsoft.text",
    name: "mailboxConnect.provider.microsoft",
  },
} as const;

function oauthOption(provider: "google" | "microsoft", options: ConnectOptions) {
  const words = OAUTH[provider];
  const name = t(words.name);
  const available = options.available[provider];
  const apps = options.apps.filter((app) => app.provider === provider);
  const detail = !available
    ? t("mailboxConnect.unavailable", { provider: name })
    : apps.length === 0
      ? t("mailboxConnect.noApp", { provider: name })
      : t(words.text);
  return {
    value: provider,
    title: t(words.title),
    detail,
    disabled: !available || apps.length === 0,
  } satisfies CardOption<Provider>;
}

export interface ProviderStepProps {
  steps: readonly WizardStep<StepId>[];
  current: StepId;
  options: ConnectOptions;
  chosen: Provider | null;
  onContinue: (provider: Provider) => void;
}

export function ProviderStep({ steps, current, options, chosen, onContinue }: ProviderStepProps) {
  const choices: CardOption<Provider>[] = [
    oauthOption("google", options),
    oauthOption("microsoft", options),
    {
      value: "smtp",
      title: mt("provider.smtp"),
      detail: options.available.smtp
        ? t("mailboxConnect.smtp.text")
        : t("mailboxConnect.unavailable", { provider: t("mailboxConnect.provider.smtp") }),
      disabled: !options.available.smtp,
    },
  ];
  const usable = choices.filter((choice) => choice.disabled !== true);
  const [picked, setPicked] = useState<Provider | null>(chosen ?? usable[0]?.value ?? null);
  const value = usable.some((choice) => choice.value === picked) ? picked : null;
  const missingApp = choices.some(
    (choice) =>
      choice.value !== "smtp" && choice.disabled === true && options.available[choice.value],
  );
  return (
    <WizardQuestion
      steps={steps}
      current={current}
      title={mt("provider.title")}
      text={t("mailboxConnect.text")}
      footer={
        <WizardFooter
          primary={
            <Button
              variant="primary"
              disabled={value === null}
              onClick={() => {
                if (value !== null) onContinue(value);
              }}
            >
              {mt("provider.continue")}
            </Button>
          }
        />
      }
    >
      <ChoiceCards
        legend={mt("provider.legend")}
        hideLegend
        value={value}
        onChange={setPicked}
        options={choices}
      />
      {missingApp ? (
        <Link to="/settings/provider-apps" className="ui-body">
          {t("mailboxConnect.noAppLink")}
        </Link>
      ) : null}
    </WizardQuestion>
  );
}
