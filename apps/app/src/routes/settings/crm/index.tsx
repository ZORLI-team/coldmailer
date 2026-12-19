/**
 * `/settings/crm` (F-048, AC-F048-4; CR-091, D-013): the optional HubSpot
 * sync. HubSpot stays off until the workspace turns it on (the `crm`
 * settings section, saved with its loaded version) and saves its own
 * private app token (`PUT` and `DELETE /v1/crm/hubspot/key`,
 * `settings.update`, recent sign-in); the token is never shown back, only
 * masked. "Import do-not-contact list" adds HubSpot's opportunity and
 * customer domains to the do-not-contact list. Loaded only when opened.
 */
import { Loading, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { crw } from "./components/messages.ts";
import { sw } from "../components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { KeySheet } from "../discovery/components/key-sheet.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { ProviderRow } from "../discovery/components/provider-row.tsx";
import { ImportDnc } from "./components/import-dnc.tsx";
import {
  CRM_SECTION,
  useCrmChanges,
  useCrms,
  useCrmSetting,
  withCrm,
  type CrmProvider,
} from "./queries.ts";

export const Route = createFileRoute("/settings/crm/")({
  component: CrmScreen,
});

function CrmScreen() {
  const crms = useCrms();
  const setting = useCrmSetting();
  const changes = useCrmChanges();
  const [editing, setEditing] = useState<CrmProvider | null>(null);
  const busy =
    changes.saveSetting.isPending || changes.removeKey.isPending || changes.saveKey.isPending;

  let body;
  if (crms.isPending || setting.isPending)
    body = <Loading shape="list" label={crw("crm.loading")} />;
  else if (crms.isError || setting.isError)
    body = <ApiProblem area="outsideProviders" error={crms.error ?? setting.error} />;
  else {
    const stored = setting.data.setting;
    const toggle = (crm: CrmProvider, on: boolean) => {
      changes.saveSetting.mutate(
        {
          path: { section: CRM_SECTION },
          body: { value: withCrm(stored.value, crm.provider, on), version: stored.version },
        },
        {
          onSuccess: () => {
            toast(
              sw(on ? "outsideProviders.turnedOn" : "outsideProviders.turnedOff", {
                name: crm.name,
              }),
            );
          },
        },
      );
    };
    const { items } = crms.data;
    body = (
      <>
        <section className="ce-app-settings" aria-label={crw("crm.providers")}>
          <h2 className="ui-title">{crw("crm.providers")}</h2>
          <ul className="ce-app-settings__list">
            {items.map((crm) => (
              <ProviderRow
                key={crm.provider}
                provider={crm}
                role={crw("crm.role", { name: crm.name })}
                busy={busy}
                onToggle={(on) => {
                  toggle(crm, on);
                }}
                onAddKey={() => {
                  changes.saveKey.reset();
                  setEditing(crm);
                }}
                onForgetKey={() => {
                  changes.removeKey.mutate(
                    { path: { provider: crm.provider } },
                    {
                      onSuccess: () => toast(sw("outsideProviders.forgotten", { name: crm.name })),
                    },
                  );
                }}
              />
            ))}
          </ul>
          <ApiProblem
            area="outsideProviders"
            error={changes.saveSetting.error ?? changes.removeKey.error}
          />
        </section>
        {items.map((crm) => (
          <ImportDnc
            key={crm.provider}
            name={crm.name}
            running={changes.importDnc.isPending}
            result={changes.importDnc.data}
            error={changes.importDnc.error}
            onImport={() => {
              changes.importDnc.mutate({ path: { provider: crm.provider } });
            }}
          />
        ))}
      </>
    );
  }

  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={crw("crm.title")} text={crw("crm.text")} />
      <SettingsLock>{body}</SettingsLock>
      {editing === null ? null : (
        <KeySheet
          name={editing.name}
          saving={changes.saveKey.isPending}
          error={changes.saveKey.error}
          onClose={() => {
            setEditing(null);
          }}
          onSave={(key) => {
            changes.saveKey.mutate(
              { path: { provider: editing.provider }, body: { key } },
              {
                onSuccess: () => {
                  toast(sw("outsideProviders.saved", { name: editing.name }));
                  setEditing(null);
                },
              },
            );
          }}
        />
      )}
    </div>
  );
}
