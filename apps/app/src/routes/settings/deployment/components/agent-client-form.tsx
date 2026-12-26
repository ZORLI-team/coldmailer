/**
 * The BuildBase agent client (CR-111): the console values to enter for
 * BuildBase's auth client of type "OAuth 2.0 provider" (the application
 * token, profile and revoke URLs on this API, PKCE on), and the client's id
 * and secret to save here. The secret is replace-only: left empty, the saved
 * one is kept and never shown back (only masked). Without a saved agent
 * client agents cannot sign in: MCP never uses the web sign-in client.
 */
import { useRemoveDeploymentAgentClient, useSaveDeploymentAgentClient } from "@ce/client";
import { Button, Field, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { CopyValue } from "../../../../components/copy-value.tsx";
import { dt } from "./messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { Deployment } from "../queries.ts";

type Saved = Deployment["agentClient"];

/** The three URLs BuildBase's agent client points at, on this API. */
export function agentUrls(apiBaseUrl: string) {
  return {
    token: `${apiBaseUrl}/v1/mcp/token`,
    profile: `${apiBaseUrl}/v1/mcp/me`,
    revoke: `${apiBaseUrl}/v1/mcp/revoke`,
  };
}

function ConsoleValues({ apiBaseUrl }: { apiBaseUrl: string }) {
  const urls = agentUrls(apiBaseUrl);
  const rows = [
    { label: dt("agent.console.type"), value: dt("agent.console.typeValue") },
    { label: dt("agent.console.pkce"), value: dt("agent.console.pkceValue") },
  ];
  return (
    <>
      <p className="ui-small">{dt("agent.console.text")}</p>
      <dl className="ui-small ce-deployment__values">
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>
              <code>{row.value}</code>
            </dd>
          </div>
        ))}
      </dl>
      <CopyValue label={dt("agent.console.token")} value={urls.token} />
      <CopyValue label={dt("agent.console.profile")} value={urls.profile} />
      <CopyValue label={dt("agent.console.revoke")} value={urls.revoke} />
    </>
  );
}

export interface AgentClientFormProps {
  saved: Saved;
  apiBaseUrl: string;
  onChanged: () => void;
}

export function AgentClientForm({ saved, apiBaseUrl, onChanged }: AgentClientFormProps) {
  const save = useSaveDeploymentAgentClient({ onSuccess: onChanged });
  const remove = useRemoveDeploymentAgentClient({ onSuccess: onChanged });
  const [clientId, setClientId] = useState(saved.clientId ?? "");
  const [clientSecret, setClientSecret] = useState("");
  const [removing, setRemoving] = useState(false);
  const complete =
    clientId.trim() !== "" && (clientSecret.trim() !== "" || saved.clientSecret !== null);

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const secret = clientSecret.trim();
    save.mutate(
      { body: { clientId: clientId.trim(), ...(secret === "" ? {} : { clientSecret: secret }) } },
      {
        onSuccess: () => {
          setClientSecret("");
          toast(dt("agent.saved"));
        },
      },
    );
  };

  return (
    <>
      <ConsoleValues apiBaseUrl={apiBaseUrl} />
      <p className="ui-small ce-deployment__now">
        {saved.clientId === null || saved.clientSecret === null
          ? dt("agent.none")
          : dt("agent.current", { clientId: saved.clientId, masked: saved.clientSecret })}
      </p>
      <form
        className="ce-app-form ce-settings__fields"
        onSubmit={onSubmit}
        aria-label={dt("agent.form")}
      >
        <Field label={dt("agent.clientId.label")} hint={dt("agent.clientId.hint")}>
          <Input
            name="agentClientId"
            autoComplete="off"
            spellCheck={false}
            value={clientId}
            onChange={(event) => {
              setClientId(event.target.value);
            }}
          />
        </Field>
        <Field
          label={dt("agent.clientSecret.label")}
          hint={
            saved.clientSecret === null
              ? dt("agent.clientSecret.hint")
              : dt("buildbase.keep", { masked: saved.clientSecret })
          }
        >
          <Input
            name="agentClientSecret"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={clientSecret}
            onChange={(event) => {
              setClientSecret(event.target.value);
            }}
          />
        </Field>
        <ApiProblem area="deployment" title={dt("notSaved")} error={save.error} />
        <div className="ce-app-form__actions">
          <Button busy={save.isPending} type="submit" disabled={save.isPending || !complete}>
            {save.isPending ? dt("agent.busy") : dt("agent.save")}
          </Button>
          {saved.clientId === null ? null : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                remove.reset();
                setRemoving(true);
              }}
            >
              {dt("agent.remove")}
            </Button>
          )}
        </div>
      </form>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={dt("agent.removeTitle")}
        text={dt("agent.removeText")}
        confirmLabel={dt("agent.remove")}
        caution
        busy={remove.isPending}
        problem={<ApiProblem area="deployment" title={dt("notSaved")} error={remove.error} />}
        onConfirm={() => {
          remove.mutate(
            {},
            {
              onSuccess: () => {
                setRemoving(false);
                setClientId("");
                setClientSecret("");
                toast(dt("agent.removed"));
              },
            },
          );
        }}
      />
    </>
  );
}
