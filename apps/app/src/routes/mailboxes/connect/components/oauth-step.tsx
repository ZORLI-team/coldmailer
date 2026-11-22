/**
 * Signing in to a Google or Microsoft mailbox (T-093; board MailboxWizard,
 * from T-023's provider row): who sees its mail, the provider app to sign
 * in through when the workspace may use several (AC-F017-3), and two ways:
 * in this browser (the provider's sign-in page, AC-F018-1), or a one-time
 * sign-in link to open in another browser, where the account is signed in.
 * The callback needs no cookie from this browser (the state and PKCE
 * verifier are kept on the server), and the link works once, for
 * OAUTH_STATE_TTL_SECONDS. While the link is out, the page reads the
 * mailboxes again whenever the person comes back to it, or on Check now,
 * and moves on once a new one is there.
 */
import { Button, Field, Input, toast } from "@ce/ui";
import { useEffect, useRef, useState } from "react";
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { t } from "../../../../messages/index.ts";
import {
  useMailboxes,
  useStartOAuth,
  type ConnectOptions,
  type OAuthProvider,
  type Visibility,
} from "../queries.ts";
import { Choice } from "./choice.tsx";
import { mt } from "./messages.ts";
import { openSignIn } from "./open-sign-in.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { StepId } from "./steps.ts";

const NAME = {
  google: "mailboxConnect.provider.google",
  microsoft: "mailboxConnect.provider.microsoft",
} as const;
const ACTION = {
  google: "mailboxConnect.google.action",
  microsoft: "mailboxConnect.microsoft.action",
} as const;

function copy(text: string): void {
  void navigator.clipboard.writeText(text).then(
    () => {
      toast(t("mailboxConnect.link.copied"));
    },
    () => {
      toast(t("mailboxConnect.link.copyFailed"));
    },
  );
}

export interface OAuthStepProps {
  steps: readonly WizardStep<StepId>[];
  current: StepId;
  provider: OAuthProvider;
  options: ConnectOptions;
  back: () => void;
  onConnected: (mailboxId: string) => void;
}

/** Moves on once a mailbox that was not there when the link was made is listed. */
function useNewMailbox(watching: boolean, onConnected: (id: string) => void) {
  const mailboxes = useMailboxes();
  const known = useRef<ReadonlySet<string> | null>(null);
  const items = mailboxes.data?.items;
  useEffect(() => {
    if (!watching || items === undefined) return;
    if (known.current === null) {
      known.current = new Set(items.map((each) => each.id));
      return;
    }
    const seen = known.current;
    const added = items.find((each) => each.mine && !seen.has(each.id));
    if (added !== undefined) onConnected(added.id);
  }, [watching, items, onConnected]);
  return mailboxes;
}

export function OAuthStep({
  steps,
  current,
  provider,
  options,
  back,
  onConnected,
}: OAuthStepProps) {
  const apps = options.apps.filter((app) => app.provider === provider);
  const [visibility, setVisibility] = useState<Visibility>("personal");
  const [chosen, setChosen] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const start = useStartOAuth();
  const share = useStartOAuth();
  const mailboxes = useNewMailbox(link !== null, onConnected);
  const appId = chosen ?? apps[0]?.id ?? null;
  const name = t(NAME[provider]);
  const ready = options.available[provider] && appId !== null;

  return (
    <WizardQuestion
      steps={steps}
      current={current}
      title={mt("signin.title")}
      text={mt("signin.text", { provider: name })}
      footer={
        <WizardFooter
          onBack={back}
          primary={
            <Button variant="primary" disabled>
              {mt("signin.continue")}
            </Button>
          }
        />
      }
    >
      <Choice
        label={t("mailboxConnect.visibility")}
        value={visibility}
        options={[
          { value: "personal", label: t("mailboxConnect.visibility.personal") },
          { value: "shared", label: t("mailboxConnect.visibility.shared") },
        ]}
        onChange={setVisibility}
      />
      {apps.length > 1 ? (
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
      {ready ? null : <p className="ui-body">{t("mailboxConnect.noApp", { provider: name })}</p>}
      <ApiProblem area="mailboxConnect" error={start.error ?? share.error} />
      <ul className="ce-wz-ways">
        <li className="ce-wz-way">
          <span className="ui-label">{mt("signin.here")}</span>
          <span className="ui-small ce-wz__muted">{mt("signin.hereText", { provider: name })}</span>
          <Button
            variant="primary"
            disabled={!ready || start.isPending || start.isSuccess}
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
            {start.isPending || start.isSuccess
              ? t("mailboxConnect.redirecting")
              : t(ACTION[provider])}
          </Button>
        </li>
        <li className="ce-wz-way">
          <span className="ui-label">{mt("signin.elsewhere")}</span>
          <span className="ui-small ce-wz__muted">{mt("signin.elsewhereText")}</span>
          <Button
            disabled={!ready || share.isPending}
            onClick={() => {
              if (appId === null) return;
              share.mutate(
                { body: { providerAppId: appId, visibility } },
                {
                  onSuccess: (answer) => {
                    setLink(answer.authorizationUrl);
                    copy(answer.authorizationUrl);
                  },
                },
              );
            }}
          >
            {link === null ? t("mailboxConnect.link.action") : t("mailboxConnect.link.again")}
          </Button>
        </li>
      </ul>
      {link === null ? null : (
        <div className="ce-wz__section">
          <Field
            label={t("mailboxConnect.link.label")}
            hint={t("mailboxConnect.link.hint", { provider: name })}
          >
            <Input
              readOnly
              value={link}
              onFocus={(event) => {
                event.currentTarget.select();
              }}
            />
          </Field>
          <div className="ce-wz__row">
            <Button
              onClick={() => {
                copy(link);
              }}
            >
              {t("mailboxConnect.link.copy")}
            </Button>
            <Button
              variant="quiet"
              disabled={mailboxes.isFetching}
              onClick={() => {
                void mailboxes.refetch();
              }}
            >
              {mt("signin.check")}
            </Button>
          </div>
          <p className="ui-body" role="status">
            {mt("signin.waiting", { provider: name })}
          </p>
        </div>
      )}
    </WizardQuestion>
  );
}
