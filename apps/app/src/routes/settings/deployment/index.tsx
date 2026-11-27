/**
 * `/settings/deployment` (T-087, CR-107): for instance admins, every section
 * first-run setup saved and the instance's own sections, each changeable
 * after setup and tested on its own ("Test" on each section, "Test all" at
 * the top): the vault key, BuildBase's details (secrets replace-only, never
 * shown back), the app addresses, BuildBase's webhook secret, workspace
 * provisioning with the backfill, the AI Gateway and tracking domains (changed
 * on their own screens), the billing mode and the AI agents' BuildBase agent
 * client (CR-111). Loaded only when opened, with
 * its own words (`messages.json`).
 */
import { useReadSession } from "@ce/client";
import { Button, Notice, Skeleton } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { suw } from "../../setup/components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { OriginsStep } from "../../setup/components/origins-step.tsx";
import { WebhookStep } from "../../setup/components/webhook-step.tsx";
import { AgentClientForm } from "./components/agent-client-form.tsx";
import { BillingForm, modeLabel } from "./components/billing-form.tsx";
import { BuildBaseForm } from "./components/buildbase-form.tsx";
import { CheckLine } from "./components/check-line.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { Backfill } from "./components/provisioning.tsx";
import { useReauthReturn } from "./components/reauth-return.tsx";
import { Section } from "./components/section.tsx";
import { TestAll } from "./components/test-all.tsx";
import { useDeploymentStyles } from "./components/deployment-styles.ts";
import { dt } from "./components/messages.ts";
import {
  useChecks,
  useDeployment,
  useDeploymentChanges,
  type Check,
  type CheckResult,
  type Checks,
  type Deployment,
  type DeploymentChanges,
} from "./queries.ts";

export const Route = createFileRoute("/settings/deployment/")({
  component: DeploymentScreen,
});

const text = (value: string | number | undefined) => String(value ?? "");

function DeploymentScreen() {
  useDeploymentStyles();
  const { deployment: app } = Route.useRouteContext();
  const session = useReadSession();
  const admin = session.data?.session.instanceAdmin === true;
  const overview = useDeployment(admin);
  const changes = useDeploymentChanges();
  const checks = useChecks();

  const back = useReauthReturn();

  let body;
  let actions;
  if (!session.isPending && !admin)
    body = (
      <Notice tone="caution" title={dt("notAdmin.title")}>
        {dt("notAdmin.text")}
      </Notice>
    );
  else if (overview.isError)
    body = <ApiProblem area="deployment" title={dt("loadFailed")} error={overview.error} />;
  else if (overview.data === undefined)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={dt("loading")} />;
  else {
    actions = <TestAll checks={checks} />;
    body = (
      <Sections
        data={overview.data}
        changes={changes}
        checks={checks}
        apiBaseUrl={app.apiBaseUrl}
        back={back}
      />
    );
  }

  return (
    <div className="ce-app-page ce-settings ce-deployment">
      <SettingsHeader title={dt("title")} text={dt("text")} actions={actions} />
      {body}
    </div>
  );
}

interface SectionsProps {
  data: Deployment;
  changes: DeploymentChanges;
  checks: Checks;
  apiBaseUrl: string;
  /** The section a fresh sign-in came back to, if any (CR-117). */
  back: string | null;
}

function Sections({ data, changes, checks, apiBaseUrl, back }: SectionsProps) {
  const test = (
    check: Check,
    name: string,
    passed: (details: CheckResult["details"]) => string,
  ) => (
    <CheckLine
      name={name}
      state={checks.states[check]}
      passed={passed}
      onRun={() => {
        void checks.run(check);
      }}
    />
  );
  const refresh = () => {
    void changes.refresh();
  };
  const { vault, buildbase, appOrigins, webhookSecret, modelGateway, tracking, billing } = data;
  const { agentClient } = data;
  const { accountId, gatewayId } = modelGateway;

  return (
    <>
      <Section
        back={back}
        id="deployment-vault"
        title={dt("vault.title")}
        text={dt("vault.text")}
        check={test("vault", dt("vault.title"), () => dt("vault.pass"))}
      >
        <p className="ui-small ce-deployment__now">
          {vault.status === "ok" ? dt("vault.ok") : vault.message}
        </p>
      </Section>

      <Section
        back={back}
        id="deployment-buildbase"
        title={dt("buildbase.title")}
        text={dt("buildbase.text")}
        check={test("buildbase", dt("buildbase.title"), (details) =>
          dt("buildbase.pass", { serverUrl: text(details["serverUrl"]) }),
        )}
      >
        {buildbase === null ? null : (
          <BuildBaseForm
            key={`${buildbase.orgId}:${buildbase.clientId}:${buildbase.serverUrl}`}
            saved={buildbase}
            save={changes.saveBuildBase}
          />
        )}
      </Section>

      <Section
        back={back}
        id="deployment-origins"
        title={suw("setup.origins.label")}
        text={dt("origins.text")}
        check={test("app_origins", suw("setup.origins.label"), (details) =>
          dt("origins.pass", { origin: text(details["origin"]) }),
        )}
      >
        {appOrigins === null ? (
          <p className="ui-small ce-deployment__now">{dt("origins.none")}</p>
        ) : (
          <OriginsStep access={{ via: "admin" }} origins={appOrigins} onSaved={refresh} />
        )}
      </Section>

      <Section
        back={back}
        id="deployment-webhook"
        title={dt("webhook.title")}
        text={dt("webhook.text")}
        check={test("webhook_secret", dt("webhook.title"), (details) =>
          dt("webhook.pass", { masked: text(details["masked"]) }),
        )}
      >
        <p className="ui-small ce-deployment__now">
          {webhookSecret === null
            ? dt("webhook.none")
            : dt("webhook.current", { masked: webhookSecret.masked })}
        </p>
        <WebhookStep apiBaseUrl={apiBaseUrl} onSaved={refresh} />
      </Section>

      <Section
        back={back}
        id="deployment-provisioning"
        title={dt("provisioning.title")}
        text={dt("provisioning.text")}
        check={test("api_token", dt("setup.buildbase.apiToken.label"), (details) =>
          dt("provisioning.pass", { workspaces: text(details["workspaces"]) }),
        )}
      >
        <Backfill backfill={changes.backfill} />
      </Section>

      <Section
        back={back}
        id="deployment-gateway"
        title={dt("gateway.title")}
        text={dt("gateway.text")}
        check={test("model_gateway", dt("gateway.title"), (details) =>
          dt("gateway.pass", {
            accountId: text(details["accountId"]),
            gatewayId: text(details["gatewayId"]),
          }),
        )}
      >
        <div className="ce-deployment__actions">
          <p className="ui-small ce-deployment__now">
            {accountId === null || gatewayId === null
              ? dt("notSet")
              : dt("gateway.current", { accountId, gatewayId })}
          </p>
          <Button asChild>
            <Link to="/settings/models" aria-label={dt("open.named", { name: dt("gateway.name") })}>
              {dt("open")}
            </Link>
          </Button>
        </div>
      </Section>

      <Section
        back={back}
        id="deployment-tracking"
        title={dt("tracking.title")}
        text={dt("tracking.text")}
        check={test("tracking", dt("tracking.title"), (details) =>
          dt("tracking.pass", { zoneName: text(details["zoneName"]) }),
        )}
      >
        <div className="ce-deployment__actions">
          <p className="ui-small ce-deployment__now">
            {tracking.configured
              ? dt("tracking.current", {
                  zone: tracking.zoneName ?? "",
                  target: tracking.cnameTarget ?? "",
                  masked: tracking.masked ?? "",
                })
              : dt("tracking.none")}
          </p>
          <Button asChild>
            <Link
              to="/settings/tracking-domains"
              aria-label={dt("open.named", { name: dt("tracking.name") })}
            >
              {dt("open")}
            </Link>
          </Button>
        </div>
      </Section>

      <Section
        back={back}
        id="deployment-billing"
        title={dt("billing.title")}
        text={dt("billing.text")}
        check={test("billing", dt("billing.title"), (details) =>
          dt("billing.pass", { mode: modeLabel(text(details["mode"])) }),
        )}
      >
        <BillingForm key={billing.version} billing={billing} save={changes.saveBilling} />
      </Section>

      <Section
        back={back}
        id="deployment-mcp"
        title={dt("mcp.title")}
        text={dt("mcp.text")}
        check={test("mcp", dt("mcp.title"), (details) =>
          dt("mcp.pass.agent", {
            server: text(details["authorizationServer"]),
            clientId: text(details["agentClientId"]),
          }),
        )}
      >
        <p className="ui-small ce-deployment__now">
          {dt("mcp.current", { url: `${apiBaseUrl}/mcp` })}
        </p>
        <AgentClientForm
          key={`${agentClient.clientId ?? ""}:${agentClient.clientSecret ?? ""}`}
          saved={agentClient}
          apiBaseUrl={apiBaseUrl}
          onChanged={refresh}
        />
      </Section>
    </>
  );
}
