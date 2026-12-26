/**
 * Home's agent card (T-092; boards Main and MobileHome): the MCP address to
 * add to an AI agent, ready to copy, and whether agent sign-in is ready
 * (`GET /v1/mcp/connection`). It says what an agent does and that it never
 * sends, launches or approves. The server keeps no record of which agents
 * connected, so the card shows whether they can. While the workspace is
 * being set up it also gives the prompt that works through every missing
 * step (CR-123, UI-18: the one place Home offers an agent).
 */
import { Button, Field, Icon, Input, Loading, Notice, toast, StatusChip, TextLink } from "@ce/ui";
import { useReadSession } from "@ce/client";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { AgentPrompt } from "../../../components/guide/agent-prompt.tsx";
import { GUIDES } from "../../../components/guide/links.ts";
import { AGENT_PATH } from "../../../components/layout/app-nav.tsx";
import { t } from "../../../messages/index.ts";
import { useAgentConnection } from "../queries.ts";
import { ht } from "./messages.ts";

function copy(text: string): void {
  void navigator.clipboard.writeText(text).then(
    () => {
      toast(ht("agent.copied"));
    },
    () => {
      toast(ht("agent.copyFailed"));
    },
  );
}

function Connection() {
  const connection = useAgentConnection();
  if (connection.isPending) return <Loading shape="row" label={ht("agent.loading")} />;
  if (connection.isError)
    return (
      <Notice tone="caution" title={ht("unknown")}>
        {ht("problem")}
        {connection.error.correlationId === null ? null : (
          <span className="ce-app-reference">
            {t("errors.reference", { id: connection.error.correlationId })}
          </span>
        )}
      </Notice>
    );
  const { endpoint, ready } = connection.data;
  return (
    <>
      <StatusChip tone={ready ? "positive" : "caution"} className="ce-home-agent__chip">
        {ht(ready ? "agent.ready" : "agent.notReady")}
      </StatusChip>
      <div className="ce-home-agent__url">
        <Field label={ht("agent.address")}>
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
          {ht("agent.copy")}
        </Button>
      </div>
      {ready ? null : <NotReady />}
    </>
  );
}

/** Who finishes agent sign-in: the instance admin, straight there (CR-126); others ask them. */
function NotReady() {
  const session = useReadSession();
  if (session.data?.session.instanceAdmin !== true)
    return <p className="ui-small ce-home-muted">{ht("agent.notReadyText")}</p>;
  return (
    <>
      <p className="ui-small ce-home-muted">{ht("agent.notReadyAdmin")}</p>
      <Button asChild variant="secondary">
        <Link to={APP_ROUTES.deployment} hash="deployment-mcp">
          {ht("agent.setUp")}
        </Link>
      </Button>
    </>
  );
}

export function AgentCard({ prompt }: { prompt: string | null }) {
  return (
    <section className="ce-home-agent" aria-labelledby="home-agent">
      <div className="ce-home-agent__head">
        <Icon name="agentAction" />
        <h2 id="home-agent" className="ui-heading">
          {ht("agent.title")}
        </h2>
      </div>
      <p className="ui-small ce-home-muted">{ht("agent.text")}</p>
      <Connection />
      {prompt === null ? null : (
        <>
          <p className="ui-small ce-home-muted">{ht("withAgent.text")}</p>
          <AgentPrompt prompt={prompt} />
        </>
      )}
      <div className="ce-home-agent__actions">
        <Button asChild variant="secondary">
          <Link to={AGENT_PATH}>{ht("agent.connect")}</Link>
        </Button>
        <TextLink
          standalone
          size="label"
          href={GUIDES.agentTools}
          external
          externalHint={t("link.newTab")}
        >
          {ht("agent.can")}
        </TextLink>
      </div>
    </section>
  );
}
