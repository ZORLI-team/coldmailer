/**
 * Step 5, the webhook (T-091; board AdminWebhook): the endpoint URL on this
 * API (from the app's configuration, with Copy) and the events to choose in
 * BuildBase, the signing secret (saved to the vault, only its masked form
 * comes back, F-012), the workspaces BuildBase already has (the provisioning
 * backfill, T-078) and live status: the `webhook_secret` deployment check,
 * which says when BuildBase's last verified delivery was handled.
 */
import { useBackfillProvisioning, useSaveBuildBaseWebhookSecret, type ApiError } from "@ce/client";
import { Button, Field, Icon, Input } from "@ce/ui";
import { useEffect, useState, type SyntheticEvent } from "react";
import { problemText, ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { formatStamp } from "../../../../lib/format.ts";
import { useChecks, type CheckState } from "../../../settings/deployment/queries.ts";
import { CopyValue } from "./copy-value.tsx";
import { StepBody, StuckPanel } from "./frame.tsx";
import { wt } from "./messages.ts";

export const WEBHOOK_PATH = "/v1/webhooks/buildbase";

function Line({ ok, children }: { ok: boolean; children: string }) {
  return (
    <li className={ok ? "ce-wizard__ok" : undefined}>
      <Icon name={ok ? "done" : "information"} />
      <span>{children}</span>
    </li>
  );
}

/** What the webhook check last said: the last delivery, waiting for one, or why it failed. */
function Delivery({ state }: { state: CheckState | undefined }) {
  if (state === undefined) return null;
  if (state.running) return <Line ok={false}>{wt("webhook.checkBusy")}</Line>;
  if (state.error !== null)
    return (
      <Line ok={false}>{`${wt("webhook.checkFailed")} ${problemText(state.error, "setup")}`}</Line>
    );
  const result = state.result;
  if (result === null) return null;
  if (result.problem !== null)
    return <Line ok={false}>{`${wt("webhook.checkFailed")} ${result.problem.message}`}</Line>;
  const last = result.details["lastDeliveryAt"];
  if (typeof last !== "number") return <Line ok={false}>{wt("webhook.waiting")}</Line>;
  return <Line ok>{wt("webhook.last", { time: formatStamp(last) })}</Line>;
}

function Workspaces({
  backfill,
  onAgain,
}: {
  backfill: ReturnType<typeof useBackfillProvisioning>;
  onAgain: () => void;
}) {
  if (backfill.isPending) return <Line ok={false}>{wt("webhook.backfillBusy")}</Line>;
  if (backfill.data !== undefined)
    return <Line ok>{wt("webhook.backfill", { ...backfill.data })}</Line>;
  if (backfill.error === null) return null;
  return (
    <li>
      <span className="ce-wizard__section">
        <ApiProblem area="setup" error={backfill.error} />
        <span>
          <Button onClick={onAgain}>{wt("webhook.backfillAgain")}</Button>
        </span>
      </span>
    </li>
  );
}

export interface WebhookStepProps {
  apiBaseUrl: string;
  /** The saved secret's masked form; null when none is saved. */
  savedMasked: string | null;
  onSaved: () => void;
}

export function WebhookStep({ apiBaseUrl, savedMasked, onSaved }: WebhookStepProps) {
  const save = useSaveBuildBaseWebhookSecret();
  const backfill = useBackfillProvisioning();
  const checks = useChecks();
  const [secret, setSecret] = useState("");
  const saved = save.data?.secret.masked ?? savedMasked;
  const { run } = checks;

  // A secret saved on an earlier visit: say at once whether BuildBase has reached us.
  const hasSaved = savedMasked !== null;
  useEffect(() => {
    if (hasSaved) void run("webhook_secret");
  }, [hasSaved, run]);

  const runBackfill = () => {
    backfill.mutate({});
  };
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
          runBackfill();
          void run("webhook_secret");
        },
      },
    );
  };

  const problem: ApiError | null = save.error;
  return (
    <StepBody
      title={wt("webhook.title")}
      text={wt("webhook.text")}
      help={
        <StuckPanel
          items={[
            { title: wt("webhook.help.never.title"), body: <p>{wt("webhook.help.never.text")}</p> },
            {
              title: wt("webhook.help.signature.title"),
              body: <p>{wt("webhook.help.signature.text")}</p>,
            },
          ]}
        />
      }
    >
      <div className="ce-wizard__panel">
        <strong className="ui-label">{wt("webhook.console")}</strong>
        <ol className="ui-body">
          <li>
            <span>{wt("webhook.one")}</span>
            <CopyValue value={`${apiBaseUrl}${WEBHOOK_PATH}`} name={wt("webhook.url")} />
          </li>
          <li>{wt("webhook.two")}</li>
          <li>{wt("webhook.three")}</li>
        </ol>
      </div>
      <form className="ce-wizard__panel" onSubmit={onSubmit} aria-label={wt("webhook.form")}>
        <Field label={wt("webhook.label")} hint={wt("webhook.hint")}>
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={secret}
            onChange={(event) => {
              setSecret(event.target.value);
            }}
          />
        </Field>
        <ApiProblem area="setup" error={problem} />
        <div className="ce-app-form__actions">
          <Button
            busy={save.isPending}
            type="submit"
            disabled={save.isPending || secret.trim() === ""}
          >
            {save.isPending ? wt("webhook.busy") : wt("webhook.action")}
          </Button>
          {saved === null ? null : (
            <Button
              disabled={checks.states.webhook_secret?.running === true}
              onClick={() => {
                void run("webhook_secret");
              }}
            >
              {wt("webhook.check")}
            </Button>
          )}
        </div>
        {saved === null ? null : (
          <div role="status">
            <ul className="ui-body ce-wizard__status">
              <Line ok>
                {save.data === undefined
                  ? wt("webhook.current", { masked: saved })
                  : wt("webhook.saved", { masked: saved })}
              </Line>
              <Workspaces backfill={backfill} onAgain={runBackfill} />
              <Delivery state={checks.states.webhook_secret} />
            </ul>
          </div>
        )}
      </form>
    </StepBody>
  );
}
