/**
 * Settings: developers, "Connect an agent" (T-088, CR-110): the MCP URL to
 * add to an AI agent, ready to copy; whether agent sign-in is ready
 * (`GET /v1/mcp/connection`), with the BuildBase agent client's console
 * values when it is not (CR-111); and what an agent can and cannot do: it reads,
 * drafts, sets up and runs outreach as the person (T-089, CR-112), and never
 * approves, sends or starts email, takes a mailbox password or changes admin
 * settings: a person does those in the app. Loaded lazily, with its own words.
 */
import { useGetAgentConnection } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { Button, Field, Input, Notice, Skeleton, StatusChip, toast } from "@ce/ui";
import { t } from "../../../../../messages/index.ts";
import "./connect-agent.css";
import { at } from "./messages.ts";

function copy(text: string): void {
  void navigator.clipboard.writeText(text).then(
    () => {
      toast(at("url.copied"));
    },
    () => {
      toast(at("url.copyFailed"));
    },
  );
}

function Abilities() {
  return (
    <>
      <h3 className="ui-body ce-app-settings__title">{at("can.heading")}</h3>
      <ul className="ui-small ce-agent__list">
        <li>{at("can.read")}</li>
        <li>{at("can.see")}</li>
        <li>{at("can.draft")}</li>
        <li>{at("can.setup")}</li>
        <li>{at("can.run")}</li>
      </ul>
      <h3 className="ui-body ce-app-settings__title">{at("cannot.heading")}</h3>
      <ul className="ui-small ce-agent__list">
        <li>{at("cannot.send")}</li>
        <li>{at("cannot.launch")}</li>
        <li>{at("cannot.password")}</li>
        <li>{at("cannot.admin")}</li>
        <li>{at("cannot.see")}</li>
      </ul>
    </>
  );
}

function Connection() {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  const connection = useGetAgentConnection({}, { enabled: chosen });
  if (connection.isPending)
    return <Skeleton className="ce-app-skeleton--row" aria-label={at("loading")} />;
  if (connection.isError)
    return (
      <Notice tone="caution" title={at("notReady")} role="alert">
        {at("problem", { message: connection.error.message })}
        {connection.error.correlationId === null ? null : (
          <span className="ce-app-reference">
            {t("errors.reference", { id: connection.error.correlationId })}
          </span>
        )}
      </Notice>
    );
  const { endpoint, ready, problem } = connection.data;
  const api = endpoint.replace(/\/mcp$/, "");
  const urls = {
    token: `${api}/v1/mcp/token`,
    profile: `${api}/v1/mcp/me`,
    revoke: `${api}/v1/mcp/revoke`,
  };
  return (
    <>
      <div className="ce-agent__url">
        <Field label={at("url.label")}>
          <Input
            readOnly
            value={endpoint}
            spellCheck={false}
            onFocus={(event) => {
              event.currentTarget.select();
            }}
          />
        </Field>
        <Button
          variant="secondary"
          onClick={() => {
            copy(endpoint);
          }}
        >
          {at("url.copy")}
        </Button>
      </div>
      <div className="ce-agent__status" role="status">
        <StatusChip tone={ready ? "positive" : "caution"}>
          {at(ready ? "ready" : "notReady")}
        </StatusChip>
        <span className="ui-small">
          {ready
            ? at("ready.text")
            : `${problem?.message ?? ""} ${at("notReady.text", urls)}`.trim()}
        </span>
      </div>
    </>
  );
}

export function ConnectAgent() {
  return (
    <section className="ce-app-settings ce-agent" aria-labelledby="developers-agent">
      <h2 id="developers-agent" className="ui-title">
        {at("heading")}
      </h2>
      <p className="ui-small">{at("text")}</p>
      <Connection />
      <Abilities />
    </section>
  );
}
