/**
 * Connect an agent (T-095, CR-114; boards ConnectAgent and MobileAgent):
 * the MCP address with Copy beside it and whether agent sign-in is ready,
 * both from the server (`GET /v1/mcp/connection`); each client's steps; and
 * what an agent can do and what stays a person's click. The server keeps no
 * record of which agents connected (BuildBase holds the grants), so the
 * board's "Connected agents" list is not drawn.
 */
import { useGetAgentConnection, useReadSession, type Schemas } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { Button, Loading, Notice, StatusChip } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { t } from "../../../../messages/index.ts";
import { CopyValue } from "../../../../components/copy-value.tsx";
import { SettingsHeader } from "../../components/settings-header.tsx";
import { Abilities } from "./abilities.tsx";
import { Clients } from "./clients.tsx";
import "../../../../styles/screens/connect-agent.css";
import { aw } from "./messages.ts";

type Connection = Schemas.AgentConnection;

function NotReady({ problem }: { problem: Connection["problem"] }) {
  const session = useReadSession();
  const admin = session.data?.session.instanceAdmin === true;
  return (
    <div className="ce-agent__not-ready">
      <p className="ui-small">
        {problem === null ? null : `${problem.message} `}
        {/* An admin is the one who finishes it (CR-118): no "ask an admin". */}
        {admin && problem !== null ? aw("notReady.adminText") : aw("notReady.text")}
      </p>
      {admin ? (
        <Button asChild variant="secondary">
          <Link to={APP_ROUTES.deployment} hash="deployment-mcp">
            {aw("notReady.open")}
          </Link>
        </Button>
      ) : null}
    </div>
  );
}

function Address({ connection }: { connection: Connection }) {
  const { endpoint, ready, problem } = connection;
  return (
    <>
      <CopyValue
        value={endpoint}
        label={aw("address.label")}
        copy={aw("address.copy")}
        copyName={aw("address.copyNamed")}
        copied={aw("address.copied")}
        copyFailed={aw("address.copyFailed")}
      />
      {ready ? (
        <p className="ui-small ce-agent__muted">{aw("ready.text")}</p>
      ) : (
        <NotReady problem={problem} />
      )}
    </>
  );
}

export function ConnectAgentScreen() {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  const connection = useGetAgentConnection({}, { enabled: chosen });

  let chip = null;
  let body;
  if (connection.isLoadingError)
    body = (
      <Notice tone="caution" title={aw("problem.title")} role="alert">
        {aw("problem")}
        {connection.error.correlationId === null ? null : (
          <span className="ce-app-reference">
            {t("errors.reference", { id: connection.error.correlationId })}
          </span>
        )}
      </Notice>
    );
  else if (connection.data === undefined) body = <Loading shape="row" label={aw("loading")} />;
  else {
    const { ready } = connection.data;
    chip = (
      <StatusChip tone={ready ? "positive" : "caution"}>
        {aw(ready ? "ready" : "notReady")}
      </StatusChip>
    );
    body = <Address connection={connection.data} />;
  }

  return (
    <div className="ce-app-page ce-settings ce-agent">
      <SettingsHeader title={aw("title")} text={aw("text")} />
      <section className="ce-agent__card ce-agent__address" aria-labelledby="agent-address">
        <div className="ce-agent__card-head">
          <h2 id="agent-address" className="ui-title">
            {aw("address.heading")}
          </h2>
          <span role="status">{chip}</span>
        </div>
        {body}
      </section>
      <div className="ce-agent__columns">
        <Clients endpoint={connection.data?.endpoint ?? null} />
        <Abilities />
      </div>
    </div>
  );
}
