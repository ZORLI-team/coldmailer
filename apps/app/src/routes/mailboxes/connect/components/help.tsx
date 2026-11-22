/**
 * The connect a mailbox wizard's guide column (T-093; board MailboxWizard):
 * before you start (what the mailbox should be), the guide for the provider,
 * the other ways to connect, and the prompt an agent can use. An agent may
 * fetch a sign-in link or the SMTP page, but SMTP passwords are typed here
 * only.
 */
import { ActionCard, ActionCardGrid } from "@ce/ui/patterns";
import { Link } from "@tanstack/react-router";
import { AgentPrompt } from "../../../../components/guide/agent-prompt.tsx";
import { GuidePanel } from "../../../../components/guide/guide-panel.tsx";
import { GUIDES } from "../../../../components/guide/links.ts";
import { mt } from "./messages.ts";
import type { Provider, StepId } from "./steps.ts";

const GUIDE_LINK: Readonly<Record<Provider, string>> = {
  google: GUIDES.google,
  microsoft: GUIDES.microsoft,
  smtp: GUIDES.domains,
};

export function connectPrompt(provider: Provider | undefined): string {
  if (provider === "smtp") return mt("prompt.smtp");
  if (provider === "microsoft") return mt("prompt.microsoft");
  if (provider === "google") return mt("prompt.google");
  return mt("prompt.any");
}

const OTHERS: readonly Provider[] = ["google", "microsoft", "smtp"];
const OTHER_WORDS = {
  google: "other.google",
  microsoft: "other.microsoft",
  smtp: "other.smtp",
} as const;

export function ConnectHelp({ provider, step }: { provider: Provider | undefined; step: StepId }) {
  return (
    <>
      <GuidePanel
        id="mailbox-wizard"
        title={mt("guide.title")}
        what={mt("guide.what")}
        why={mt("guide.why")}
        steps={[mt("guide.1"), mt("guide.2"), mt("guide.3")]}
        href={GUIDE_LINK[provider ?? "google"]}
      />
      {step === "signin" && provider !== undefined ? (
        <section className="ce-wz__section" aria-labelledby="ce-wz-others">
          <h2 id="ce-wz-others" className="ui-heading">
            {mt("other.title")}
          </h2>
          <ActionCardGrid>
            {OTHERS.filter((other) => other !== provider).map((other) => (
              <li key={other}>
                <ActionCard asChild title={mt(OTHER_WORDS[other])}>
                  <Link to="/mailboxes/connect" search={{ provider: other }} />
                </ActionCard>
              </li>
            ))}
          </ActionCardGrid>
        </section>
      ) : null}
      <AgentPrompt prompt={connectPrompt(provider)} headingLevel={2} />
      <p className="ui-small ce-wz__muted">{mt("guide.passwords")}</p>
    </>
  );
}
