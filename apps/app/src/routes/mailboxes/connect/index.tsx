/**
 * `/mailboxes/connect` (F-018 screens: Connect a mailbox, from
 * design/screens/Onboarding.dc.html): connect a Google or Microsoft mailbox
 * through a provider app, or any other with SMTP and IMAP, choosing whether
 * it is private or shared; see and remove the mailboxes connected so far.
 * The OAuth callback sends people back here with `connected` or `problem`.
 */
import { Notice, Skeleton } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { t } from "../../../messages/index.ts";
import { Choice } from "./components/choice.tsx";
import { MailboxList } from "./components/mailbox-list.tsx";
import { problemText } from "./components/problem.tsx";
import { ProviderRow } from "./components/provider-row.tsx";
import { SmtpRow } from "./components/smtp-row.tsx";
import { useConnectOptions, type Visibility } from "./queries.ts";

const searchSchema = z.object({
  connected: z.string().optional(),
  reconnected: z.string().optional(),
  problem: z.string().optional(),
});

export const Route = createFileRoute("/mailboxes/connect/")({
  validateSearch: searchSchema,
  component: ConnectMailboxScreen,
});

function Outcome() {
  const { connected, reconnected, problem } = Route.useSearch();
  if (problem !== undefined)
    return (
      <Notice tone="caution" title={t("mailboxConnect.problemTitle")} role="alert">
        {problemText(problem)}
      </Notice>
    );
  if (connected === undefined) return null;
  return (
    <Notice role="status">
      {t(reconnected === undefined ? "mailboxConnect.done" : "mailboxConnect.reconnected")}
    </Notice>
  );
}

function ConnectMailboxScreen() {
  const options = useConnectOptions();
  const [visibility, setVisibility] = useState<Visibility>("personal");
  return (
    <div className="ce-app-page">
      <h1 className="ui-display">{t("mailboxConnect.title")}</h1>
      <p className="ui-body">{t("mailboxConnect.text")}</p>
      <Outcome />
      {options.isPending ? (
        <Skeleton className="ce-app-skeleton--row" aria-label={t("mailboxConnect.loading")} />
      ) : options.isError ? (
        <Notice tone="caution" title={t("mailboxConnect.problemTitle")} role="alert">
          {problemText(options.error.code, options.error.message)}
        </Notice>
      ) : (
        <section className="ce-app-settings" aria-label={t("mailboxConnect.title")}>
          <Choice
            label={t("mailboxConnect.visibility")}
            value={visibility}
            options={[
              { value: "personal", label: t("mailboxConnect.visibility.personal") },
              { value: "shared", label: t("mailboxConnect.visibility.shared") },
            ]}
            onChange={setVisibility}
          />
          <ul className="ce-app-settings__list">
            <ProviderRow provider="google" options={options.data} visibility={visibility} />
            <ProviderRow provider="microsoft" options={options.data} visibility={visibility} />
            <SmtpRow options={options.data} visibility={visibility} />
          </ul>
        </section>
      )}
      <MailboxList />
    </div>
  );
}
