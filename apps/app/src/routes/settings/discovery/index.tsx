/**
 * `/settings/discovery` (F-036, AC-F036-3; CR-071, D-013): the outside
 * providers that suggest companies to import. Each stays off until the
 * workspace turns it on (the `discovery` settings section) and saves its own
 * key (`PUT` and `DELETE /v1/discovery/{provider}/key`, `settings.update`,
 * recent sign-in). The key is never shown back. Import's "Find companies"
 * searches the providers that are on.
 */
import { Loading, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { diw } from "./components/messages.ts";
import { sw } from "../components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { KeySheet } from "./components/key-sheet.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { ProviderRow } from "./components/provider-row.tsx";
import {
  DISCOVERY_SECTION,
  enabledOf,
  useDiscoveryChanges,
  useDiscoveryProviders,
  useDiscoverySetting,
  type DiscoveryProvider,
} from "./queries.ts";

export const Route = createFileRoute("/settings/discovery/")({
  component: DiscoveryScreen,
});

function DiscoveryScreen() {
  const providers = useDiscoveryProviders();
  const setting = useDiscoverySetting();
  const changes = useDiscoveryChanges();
  const [editing, setEditing] = useState<DiscoveryProvider | null>(null);
  const busy =
    changes.saveSetting.isPending || changes.forgetKey.isPending || changes.saveKey.isPending;

  let body;
  if (providers.isPending || setting.isPending)
    body = <Loading shape="list" label={diw("discovery.loading")} />;
  else if (providers.isError || setting.isError)
    body = <ApiProblem area="outsideProviders" error={providers.error ?? setting.error} />;
  else {
    const stored = setting.data.setting;
    const toggle = (provider: DiscoveryProvider, on: boolean) => {
      const others = enabledOf(stored.value).filter((each) => each !== provider.provider);
      changes.saveSetting.mutate(
        {
          path: { section: DISCOVERY_SECTION },
          body: {
            value: { enabled: on ? [...others, provider.provider] : others },
            version: stored.version,
          },
        },
        {
          onSuccess: () => {
            toast(
              sw(on ? "outsideProviders.turnedOn" : "outsideProviders.turnedOff", {
                name: provider.name,
              }),
            );
          },
        },
      );
    };
    body = (
      <section className="ce-app-settings" aria-label={diw("discovery.providers")}>
        <h2 className="ui-title">{diw("discovery.providers")}</h2>
        <p className="ui-body">{diw("discovery.providersText")}</p>
        <ul className="ce-app-settings__list">
          {providers.data.items.map((provider) => (
            <ProviderRow
              key={provider.provider}
              provider={provider}
              role={diw("discovery.role")}
              busy={busy}
              onToggle={(on) => {
                toggle(provider, on);
              }}
              onAddKey={() => {
                changes.saveKey.reset();
                setEditing(provider);
              }}
              onForgetKey={() => {
                changes.forgetKey.mutate(
                  { path: { provider: provider.provider } },
                  {
                    onSuccess: () =>
                      toast(sw("outsideProviders.forgotten", { name: provider.name })),
                  },
                );
              }}
            />
          ))}
        </ul>
        <ApiProblem
          area="outsideProviders"
          error={changes.saveSetting.error ?? changes.forgetKey.error}
        />
      </section>
    );
  }

  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={diw("discovery.title")} text={diw("discovery.text")} />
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
