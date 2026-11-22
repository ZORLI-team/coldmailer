/**
 * `/settings/provider-apps` (F-017 screens: Settings: provider apps, from
 * design/screens/Settings.dc.html): the Google and Microsoft apps this
 * workspace connects mailboxes through, its own first and then the
 * instance's, with what needs attention, health, and adding, editing,
 * disabling and enabling them.
 */
import { useReadSession } from "@ce/client";
import { Button, EmptyState, Icon, Skeleton, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { paw } from "./components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { AppNotices } from "./components/app-notices.tsx";
import { AppSheet } from "./components/app-sheet.tsx";
import { AppsTable } from "./components/apps-table.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { isInstanceApp, useProviderApps, useUpdateApp, type ProviderApp } from "./queries.ts";

export const Route = createFileRoute("/settings/provider-apps/")({
  component: ProviderAppsScreen,
});

type Editing = { app: ProviderApp | null } | null;

function ProviderAppsScreen() {
  const apps = useProviderApps();
  const session = useReadSession();
  const update = useUpdateApp();
  const [editing, setEditing] = useState<Editing>(null);
  const instanceAdmin = session.data?.session.instanceAdmin === true;
  const canChange = (app: ProviderApp) => !isInstanceApp(app) || instanceAdmin;

  const toggle = (app: ProviderApp) => {
    const disabled = !app.disabled;
    const input = { path: { id: app.id }, body: { disabled } };
    const options = {
      onSuccess: () => {
        toast(paw(disabled ? "providerApps.disabled" : "providerApps.enabled", { name: app.name }));
      },
    };
    if (isInstanceApp(app)) update.instance.mutate(input, options);
    else update.workspace.mutate(input, options);
  };

  const addButton = (
    <Button
      variant="primary"
      onClick={() => {
        setEditing({ app: null });
      }}
    >
      <Icon name="add" />
      {paw("providerApps.add")}
    </Button>
  );

  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader
        title={paw("providerApps.title")}
        text={paw("providerApps.text")}
        actions={apps.data !== undefined && apps.data.items.length > 0 ? addButton : undefined}
      />
      {apps.isPending ? (
        <Skeleton className="ce-app-skeleton--row" aria-label={paw("providerApps.loading")} />
      ) : apps.isError ? (
        <ApiProblem area="providerApps" error={apps.error} />
      ) : apps.data.items.length === 0 ? (
        <EmptyState
          title={paw("providerApps.emptyTitle")}
          text={paw("providerApps.emptyText")}
          action={addButton}
        />
      ) : (
        <>
          <AppNotices apps={apps.data.items} />
          <ApiProblem area="providerApps" error={update.workspace.error ?? update.instance.error} />
          <AppsTable
            apps={apps.data.items}
            canChange={canChange}
            onEdit={(app) => {
              setEditing({ app });
            }}
            onToggle={toggle}
          />
        </>
      )}
      {editing === null ? null : (
        <AppSheet
          app={editing.app}
          redirectUri={apps.data?.redirectUri ?? ""}
          instanceAdmin={instanceAdmin}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
