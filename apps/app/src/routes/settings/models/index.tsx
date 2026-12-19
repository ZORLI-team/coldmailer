/**
 * `/settings/models` (F-026 screens: Settings: models, from
 * design/screens/Settings.dc.html): the model each task uses in this
 * workspace (AC-F026-1), this month's calls and spend against the cap
 * (AC-F026-3), the providers' keys, the rules for members' own choices
 * (AC-F026-4) and, for instance admins, the instance's AI Gateway, default
 * models and provider keys (CR-145).
 */
import { useReadSession } from "@ce/client";
import { Loading, Notice } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { mow } from "./components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { GatewaySettings } from "./components/gateway-settings.tsx";
import { InstanceModels } from "./components/instance-models.tsx";
import { MemberRules } from "./components/member-rules.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { ProviderKeys } from "./components/provider-keys.tsx";
import { SpendNotice } from "./components/spend-notice.tsx";
import { TasksTable } from "./components/tasks-table.tsx";
import { useModelChanges, useModels } from "./queries.ts";

export const Route = createFileRoute("/settings/models/")({
  component: ModelsScreen,
});

function ModelsScreen() {
  const models = useModels();
  const session = useReadSession();
  const changes = useModelChanges();
  const instanceAdmin = session.data?.session.instanceAdmin === true;
  const changeError = changes.saveProfile.error ?? changes.removeProfile.error ?? null;

  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={mow("models.title")} text={mow("models.text")} />
      {models.isPending ? (
        <Loading shape="list" label={mow("models.loading")} />
      ) : models.isError ? (
        <ApiProblem area="models" error={models.error} />
      ) : (
        <>
          {models.data.transport.binding || models.data.transport.gateway ? null : (
            <Notice tone="caution" role="status" title={mow("models.transport.title")}>
              {mow("models.transport.text")}
            </Notice>
          )}
          <ApiProblem area="models" error={changeError} />
          <SettingsLock>
            <TasksTable overview={models.data} changes={changes} />
            <SpendNotice usage={models.data.usage} />
            <MemberRules providers={models.data.providers} save={changes.saveRules} />
            <ProviderKeys providers={models.data.providers} changes={changes} />
          </SettingsLock>
          {instanceAdmin ? (
            <>
              <GatewaySettings save={changes.saveGateway} />
              <InstanceModels overview={models.data} changes={changes} />
              <ProviderKeys providers={models.data.providers} changes={changes} scope="instance" />
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
