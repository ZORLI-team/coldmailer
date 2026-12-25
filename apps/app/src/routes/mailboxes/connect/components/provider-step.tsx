/**
 * The connect a mailbox wizard's first question (T-093; board
 * MailboxWizard): where the mailbox lives. Google signs in through a
 * provider app (AC-F017-3), so it says why when none is set up or this
 * server has no adapter for it; any other host connects with SMTP
 * and IMAP.
 */
import { Button, TextLink } from "@ce/ui";
import { ChoiceCards, type CardOption } from "@ce/ui/patterns";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import type { ConnectOptions } from "../queries.ts";
import { mt } from "./messages.ts";
import type { Provider, StepId } from "./steps.ts";

function googleOption(options: ConnectOptions) {
  const provider = mt("mailboxConnect.provider.google");
  const available = options.available.google;
  const noApp = options.apps.length === 0;
  const detail = !available
    ? mt("mailboxConnect.unavailable", { provider })
    : noApp
      ? mt("mailboxConnect.noApp", { provider })
      : mt("mailboxConnect.google.text");
  return {
    value: "google",
    title: mt("mailboxConnect.google.title"),
    detail,
    disabled: !available || noApp,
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
    googleOption(options),
    {
      value: "smtp",
      title: mt("provider.smtp"),
      detail: options.available.smtp
        ? mt("mailboxConnect.smtp.text")
        : mt("mailboxConnect.unavailable", { provider: mt("mailboxConnect.provider.smtp") }),
      disabled: !options.available.smtp,
    },
  ];
  const usable = choices.filter((choice) => choice.disabled !== true);
  const [picked, setPicked] = useState<Provider | null>(chosen ?? usable[0]?.value ?? null);
  const value = usable.some((choice) => choice.value === picked) ? picked : null;
  const missingApp = options.available.google && options.apps.length === 0;
  return (
    <WizardQuestion
      steps={steps}
      current={current}
      title={mt("provider.title")}
      text={mt("mailboxConnect.text")}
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
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.providerApps}>{mt("mailboxConnect.noAppLink")}</Link>
        </TextLink>
      ) : null}
    </WizardQuestion>
  );
}
