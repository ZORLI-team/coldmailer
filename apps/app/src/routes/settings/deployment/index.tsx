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
import { t } from "../../../messages/index.ts";
import { OriginsStep } from "../../setup/components/origins-step.tsx";
import { WebhookStep } from "../../setup/components/webhook-step.tsx";
import { AgentClientForm } from "./components/agent-client-form.tsx";
import { BillingForm, modeLabel } from "./components/billing-form.tsx";
import { BuildBaseForm } from "./components/buildbase-form.tsx";
import { CheckLine } from "./components/check-line.tsx";
import { Problem } from "./components/problem.tsx";
import { Backfill } from "./components/provisioning.tsx";
import { Section } from "./components/section.tsx";
import { TestAll } from "./components/test-all.tsx";
import "./components/deployment.css";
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
  const { deployment: app } = Route.useRouteContext();
  const session = useReadSession();
  const admin = session.data?.session.instanceAdmin === true;
  const overview = useDeployment(admin);
  const changes = useDeploymentChanges();
  const checks = useChecks();

  let body;
  if (!session.isPending && !admin)
    body = (
      <Notice tone="caution" title={dt("notAdmin.title")}>
        {dt("notAdmin.text")}
      </Notice>
    );
  else if (overview.isError) body = <Problem title={dt("loadFailed")} error={overview.error} />;
  else if (overview.data === undefined)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={dt("loading")} />;
  else
    body = (
      <>
        <TestAll checks={checks} />
        <Sections
          data={overview.data}
          changes={changes}
          checks={checks}
          apiBaseUrl={app.apiBaseUrl}
        />
      </>
    );

  return (
    <div className="ce-app-page">
      <Link to="/settings" className="ui-small">
        {t("outsideProviders.back")}
      </Link>
      <h1 className="ui-display">{dt("title")}</h1>
      <p className="ui-body">{dt("text")}</p>
      {body}
    </div>
  );
}

interface SectionsProps {
  data: Deployment;
  changes: DeploymentChanges;
  checks: Checks;
  apiBaseUrl: string;
}

function Sections({ data, changes, checks, apiBaseUrl }: SectionsProps) {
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
      <Section id="deployment-vault" title={dt("vault.title")} text={dt("vault.text")}>
        <p className="ui-small ce-deployment__now">
          {vault.status === "ok" ? dt("vault.ok") : vault.message}
        </p>
        {test("vault", dt("vault.title"), () => dt("vault.pass"))}
      </Section>

      <Section id="deployment-buildbase" title={dt("buildbase.title")} text={dt("buildbase.text")}>
        {buildbase === null ? null : (
          <BuildBaseForm
            key={`${buildbase.orgId}:${buildbase.clientId}:${buildbase.serverUrl}`}
            saved={buildbase}
            save={changes.saveBuildBase}
          />
        )}
        {test("buildbase", dt("buildbase.title"), (details) =>
          dt("buildbase.pass", { serverUrl: text(details["serverUrl"]) }),
        )}
      </Section>

      <Section id="deployment-origins" title={t("setup.origins.label")} text={dt("origins.text")}>
        {appOrigins === null ? (
          <p className="ui-small ce-deployment__now">{dt("origins.none")}</p>
        ) : (
          <OriginsStep access={{ via: "admin" }} origins={appOrigins} onSaved={refresh} />
        )}
        {test("app_origins", t("setup.origins.label"), (details) =>
          dt("origins.pass", { origin: text(details["origin"]) }),
        )}
      </Section>

      <Section id="deployment-webhook" title={dt("webhook.title")} text={dt("webhook.text")}>
        <p className="ui-small ce-deployment__now">
          {webhookSecret === null
            ? dt("webhook.none")
            : dt("webhook.current", { masked: webhookSecret.masked })}
        </p>
        <WebhookStep apiBaseUrl={apiBaseUrl} onSaved={refresh} />
        {test("webhook_secret", dt("webhook.title"), (details) =>
          dt("webhook.pass", { masked: text(details["masked"]) }),
        )}
      </Section>

      <Section
        id="deployment-provisioning"
        title={dt("provisioning.title")}
        text={dt("provisioning.text")}
      >
        <Backfill backfill={changes.backfill} />
        {test("api_token", t("setup.buildbase.apiToken.label"), (details) =>
          dt("provisioning.pass", { workspaces: text(details["workspaces"]) }),
        )}
      </Section>

      <Section id="deployment-gateway" title={dt("gateway.title")} text={dt("gateway.text")}>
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
        {test("model_gateway", dt("gateway.title"), (details) =>
          dt("gateway.pass", {
            accountId: text(details["accountId"]),
            gatewayId: text(details["gatewayId"]),
          }),
        )}
      </Section>

      <Section id="deployment-tracking" title={dt("tracking.title")} text={dt("tracking.text")}>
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
        {test("tracking", dt("tracking.title"), (details) =>
          dt("tracking.pass", { zoneName: text(details["zoneName"]) }),
        )}
      </Section>

      <Section id="deployment-billing" title={dt("billing.title")} text={dt("billing.text")}>
        <BillingForm key={billing.version} billing={billing} save={changes.saveBilling} />
        {test("billing", dt("billing.title"), (details) =>
          dt("billing.pass", { mode: modeLabel(text(details["mode"])) }),
        )}
      </Section>

      <Section id="deployment-mcp" title={dt("mcp.title")} text={dt("mcp.text")}>
        <p className="ui-small ce-deployment__now">
          {dt("mcp.current", { url: `${apiBaseUrl}/mcp` })}
        </p>
        <AgentClientForm
          key={`${agentClient.clientId ?? ""}:${agentClient.clientSecret ?? ""}`}
          saved={agentClient}
          apiBaseUrl={apiBaseUrl}
          onChanged={refresh}
        />
        {test("mcp", dt("mcp.title"), (details) =>
          dt("mcp.pass.agent", {
            server: text(details["authorizationServer"]),
            clientId: text(details["agentClientId"]),
          }),
        )}
      </Section>
    </>
  );
}
