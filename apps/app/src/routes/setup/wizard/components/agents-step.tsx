/**
 * Step 6, optional AI agents (T-091, CR-111): the BuildBase agent client,
 * saved exactly as Settings: deployment saves it (the same form and routes;
 * the secret is replace-only and only ever shown masked), and the MCP
 * address agents connect to, from the app's configuration.
 */
import { AgentClientForm } from "../../../settings/deployment/components/agent-client-form.tsx";
import "../../../../styles/screens/deployment.css";
import type { Deployment } from "../../../settings/deployment/queries.ts";
import { CopyValue } from "../../../../components/copy-value.tsx";
import { Check, StepBody, StuckPanel } from "./frame.tsx";
import { wt } from "./messages.ts";

export interface AgentsStepProps {
  apiBaseUrl: string;
  saved: Deployment["agentClient"];
  onChanged: () => void;
}

export function AgentsStep({ apiBaseUrl, saved, onChanged }: AgentsStepProps) {
  return (
    <StepBody
      title={wt("agents.title")}
      text={wt("agents.text")}
      help={
        <StuckPanel
          items={[
            { title: wt("agents.help.later.title"), body: <p>{wt("agents.help.later.text")}</p> },
            { title: wt("agents.help.kind.title"), body: <p>{wt("agents.help.kind.text")}</p> },
          ]}
        />
      }
    >
      <div className="ce-wizard__section">
        <strong className="ui-label">{wt("agents.endpoint")}</strong>
        <CopyValue value={`${apiBaseUrl}/mcp`} label={wt("agents.endpointName")} />
      </div>
      <div className="ce-wizard__panel">
        <AgentClientForm
          key={`${saved.clientId ?? ""}:${saved.clientSecret ?? ""}`}
          saved={saved}
          apiBaseUrl={apiBaseUrl}
          onChanged={onChanged}
        />
        {saved.clientId === null ? null : <Check>{wt("agents.done")}</Check>}
      </div>
    </StepBody>
  );
}
