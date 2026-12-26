/**
 * `/settings/provider-apps` (F-017 screens: Settings: provider apps, from
 * design/screens/Settings.dc.html): the Google apps this
 * workspace connects mailboxes through, its own first and then the
 * instance's, with what needs attention, health, and adding, editing,
 * disabling and enabling them.
 */
import { useReadSession } from "@ce/client";
import { Button, EmptyState, Icon, Loading, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { paw } from "./components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { useHolds } from "../../../lib/access.ts";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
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
  const [disabling, setDisabling] = useState<ProviderApp | null>(null);
  const problem = (
    <ApiProblem area="providerApps" error={update.workspace.error ?? update.instance.error} />
  );
  const instanceAdmin = session.data?.session.instanceAdmin === true;
  // Members read the apps; Owners and Admins change the workspace's own (settings.update).
  const mayUpdate = useHolds(SETTINGS_UPDATE) !== false;
  // An app of a provider no longer supported (Microsoft, CR-146) is only listed.
  const canChange = (app: ProviderApp) =>
    app.health.status !== "unsupported" && (isInstanceApp(app) ? instanceAdmin : mayUpdate);

  const toggle = (app: ProviderApp) => {
    const disabled = !app.disabled;
    const input = { path: { id: app.id }, body: { disabled } };
    const options = {
      onSuccess: () => {
        setDisabling(null);
        toast(paw(disabled ? "providerApps.disabled" : "providerApps.enabled", { name: app.name }));
      },
    };
    if (isInstanceApp(app)) update.instance.mutate(input, options);
    else update.workspace.mutate(input, options);
  };

  const addButton =
    !mayUpdate && !instanceAdmin ? undefined : (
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
        <Loading shape="list" label={paw("providerApps.loading")} />
      ) : apps.isLoadingError ? (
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
          {disabling === null ? problem : null}
          <AppsTable
            apps={apps.data.items}
            canChange={canChange}
            onEdit={(app) => {
              setEditing({ app });
            }}
            onToggle={(app) => {
              // Turning one off stops the mailboxes connected through it, so it asks (CR-226).
              if (app.disabled) toggle(app);
              else {
                update.workspace.reset();
                update.instance.reset();
                setDisabling(app);
              }
            }}
          />
        </>
      )}
      <ConfirmDialog
        open={disabling !== null}
        onOpenChange={(open) => {
          if (!open) setDisabling(null);
        }}
        title={paw("providerApps.disableTitle", { name: disabling?.name ?? "" })}
        text={paw(
          disabling !== null && isInstanceApp(disabling)
            ? "providerApps.disableInstanceText"
            : "providerApps.disableText",
          { count: disabling?.health.mailboxes ?? 0 },
        )}
        confirmLabel={paw("providerApps.disable")}
        caution
        busy={update.workspace.isPending || update.instance.isPending}
        problem={problem}
        onConfirm={() => {
          if (disabling !== null) toggle(disabling);
        }}
      />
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
