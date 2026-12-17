/**
 * Step 1, the setup code (T-091; board AdminSetupCode): where to find the
 * code the API wrote to its Worker logs (the exact place in the Cloudflare
 * dashboard, or the terminal), the SETUP_TOKEN fallback, and the form that
 * checks it (`POST /v1/setup/verify`, AC-F009-3). The code stays in this
 * page's memory, never in storage.
 */
import { DEFAULT_RESOURCE_PREFIX } from "@ce/brand";
import { useVerifySetup, type Schemas } from "@ce/client";
import { Button, Field, Input, TextLink } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { SetupStatus } from "../../components/access.ts";
import { Check, StepBody, StuckPanel, withNode } from "./frame.tsx";
import { CLOUDFLARE_DASHBOARD } from "./links.ts";
import { wt } from "./messages.ts";
import { t } from "../../../../messages/index.ts";

export type AccessKind = Schemas.PublicSetupStatus["access"];

export interface CodeFormProps {
  kind: AccessKind | undefined;
  onAccepted: (token: string, status: SetupStatus, via: "token" | "admin") => void;
}

/** The setup code (or SETUP_TOKEN) field and its check. */
export function CodeForm({ kind, onAccepted }: CodeFormProps) {
  const verify = useVerifySetup();
  const [token, setToken] = useState("");
  const usesToken = kind === "setup_token";

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const value = token.trim();
    if (value === "") return;
    verify.mutate(
      { body: { token: value } },
      {
        onSuccess: (answer) => {
          onAccepted(value, answer.setup, answer.via);
        },
      },
    );
  };

  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-label={wt("code.three.title")}>
      <Field
        label={wt(usesToken ? "code.tokenLabel" : "code.label")}
        hint={wt(usesToken ? "code.tokenHint" : "code.hint")}
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(event) => {
            setToken(event.target.value);
          }}
        />
      </Field>
      <ApiProblem area="setup" error={verify.error} />
      <div className="ce-app-form__actions">
        <Button
          busy={verify.isPending}
          type="submit"
          disabled={verify.isPending || token.trim() === ""}
        >
          {verify.isPending ? wt("code.busy") : wt("code.action")}
        </Button>
      </div>
    </form>
  );
}

/** The API's Worker, by the host it serves when the app knows it. */
export function WorkerName({ name }: { name: string | null }) {
  if (name === null) return <>{wt("code.one.worker")}</>;
  return withNode(wt("code.one.workerAt"), "host", <code>{name}</code>);
}

export interface CodeStepProps extends CodeFormProps {
  /** The code was accepted on this page. */
  accepted: boolean;
  /** Setup is saved already, so the code has done its job. */
  saved: boolean;
  worker: string | null;
}

/** The API Worker's name when the instance kept the default prefix. */
const DEFAULT_WORKER = `${DEFAULT_RESOURCE_PREFIX}-api`;

function CodeHelp() {
  const command = wt("code.help.terminal.command", { worker: DEFAULT_WORKER });
  return (
    <StuckPanel
      items={[
        { title: wt("code.help.none.title"), body: <p>{wt("code.help.none.text")}</p> },
        {
          title: wt("code.help.terminal.title"),
          body: (
            <>
              <p>{wt("code.help.terminal.text")}</p>
              <code className="ce-wizard__command">{command}</code>
            </>
          ),
        },
        { title: wt("code.help.refused.title"), body: <p>{wt("code.help.refused.text")}</p> },
      ]}
    />
  );
}

export function CodeStep({ accepted, saved, worker, kind, onAccepted }: CodeStepProps) {
  const usesToken = kind === "setup_token";
  let body;
  if (saved) body = <Check>{wt("code.done")}</Check>;
  else if (accepted) body = <Check>{wt("code.accepted")}</Check>;
  else if (usesToken) body = <CodeForm kind={kind} onAccepted={onAccepted} />;
  else
    body = (
      <ol className="ce-wizard__howto">
        <li>
          <div className="ce-wizard__howto-body">
            <strong className="ui-label">{wt("code.one.title")}</strong>
            <span className="ui-small ce-wizard__muted">
              {withNode(wt("code.one.text"), "worker", <WorkerName name={worker} />)}
            </span>
            <TextLink
              standalone
              size="small"
              href={CLOUDFLARE_DASHBOARD}
              external
              externalHint={t("link.newTab")}
            >
              {wt("code.one.link")}
            </TextLink>
          </div>
        </li>
        <li>
          <div className="ce-wizard__howto-body">
            <strong className="ui-label">{wt("code.two.title")}</strong>
            <span className="ui-small ce-wizard__muted">{wt("code.two.text")}</span>
            <div className="ce-wizard__log" role="img" aria-label={wt("code.log.label")}>
              <div>{wt("code.log.line")}</div>
              <div>{wt("code.log.value")}</div>
            </div>
          </div>
        </li>
        <li>
          <div className="ce-wizard__howto-body">
            <strong className="ui-label">{wt("code.three.title")}</strong>
            <CodeForm kind={kind} onAccepted={onAccepted} />
          </div>
        </li>
      </ol>
    );
  return (
    <StepBody
      title={wt("code.title")}
      text={usesToken ? wt("code.tokenText") : wt("code.text")}
      help={<CodeHelp />}
    >
      {body}
    </StepBody>
  );
}
