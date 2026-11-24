/**
 * The connect a mailbox wizard (T-093, CR-114; board MailboxWizard): the
 * provider, its sign-in or the SMTP and IMAP form, then the mailbox ready
 * to send. The step comes from the page's address: the provider picked,
 * and what the provider's return reports once the server has saved the
 * mailbox.
 */
import { Notice, Skeleton } from "@ce/ui";
import { AgentPrompt } from "../../../../components/guide/agent-prompt.tsx";
import { WizardFrame } from "../../../../components/wizard/wizard-frame.tsx";
import { t } from "../../../../messages/index.ts";
import { useConnectOptions } from "../queries.ts";
import { ConnectHelp, connectPrompt } from "./help.tsx";
import { MailboxList } from "./mailbox-list.tsx";
import { mt } from "./messages.ts";
import { OAuthStep } from "./oauth-step.tsx";
import { ApiProblem, knownProblem } from "../../../../components/problem/api-problem.tsx";
import { ProviderStep } from "./provider-step.tsx";
import { ReadyStep } from "./ready-step.tsx";
import { SmtpStep } from "./smtp-step.tsx";
import { connectSteps, placeOf, type ConnectSearch, type StepId } from "./steps.ts";

export interface ConnectWizardProps {
  search: ConnectSearch;
  go: (next: ConnectSearch) => void;
}

function Returned({ problem }: { problem: string | undefined }) {
  if (problem === undefined) return null;
  return (
    <Notice tone="caution" title={t("mailboxConnect.problemTitle")} role="alert">
      {knownProblem(problem, "mailboxConnect") ??
        mt("mailboxConnect.problem.other", { code: problem })}
    </Notice>
  );
}

export function ConnectWizard({ search, go }: ConnectWizardProps) {
  const options = useConnectOptions();
  const steps = connectSteps(search);
  const current = placeOf(search);
  const open = (step: StepId) => {
    if (step === "provider") go({});
    else if (step === "signin") go({ provider: search.provider });
  };
  const back = () => {
    open(current === "signin" ? "provider" : "signin");
  };

  let body;
  if (options.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={mt("mailboxConnect.loading")} />;
  else if (options.isError) body = <ApiProblem area="mailboxConnect" error={options.error} />;
  else if (current === "provider")
    body = (
      <ProviderStep
        steps={steps}
        current={current}
        options={options.data}
        chosen={search.provider ?? null}
        onContinue={(provider) => {
          go({ provider });
        }}
      />
    );
  else if (current === "ready")
    body = (
      <ReadyStep
        steps={steps}
        current={current}
        mailboxId={search.connected ?? ""}
        reconnected={search.reconnected !== undefined}
        onAnother={() => {
          go({});
        }}
      />
    );
  else if (search.provider === "smtp")
    body = (
      <SmtpStep
        steps={steps}
        current={current}
        options={options.data}
        back={back}
        onConnected={(id, reconnected) => {
          go({ provider: "smtp", connected: id, reconnected: reconnected ? "1" : undefined });
        }}
      />
    );
  else
    body = (
      <OAuthStep
        steps={steps}
        current={current}
        provider={search.provider ?? "google"}
        options={options.data}
        back={back}
        onConnected={(id) => {
          go({ provider: search.provider, connected: id });
        }}
      />
    );

  return (
    <WizardFrame
      name={mt("name")}
      closeTo="/mailboxes"
      steps={steps}
      current={current}
      onOpen={open}
      help={<ConnectHelp provider={search.provider} step={current} />}
      prompt={<AgentPrompt prompt={connectPrompt(search.provider)} look="compact" />}
    >
      <Returned problem={search.problem} />
      {body}
      {current === "provider" ? <MailboxList /> : null}
    </WizardFrame>
  );
}
