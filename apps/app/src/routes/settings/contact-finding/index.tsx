/**
 * `/settings/contact-finding` (F-039, AC-F039-2, AC-F039-3; CR-074, D-013):
 * which found addresses may be enrolled (risky ones, free mail), and the
 * outside finder (Hunter) and verifier (ZeroBounce). Both stay off until the
 * workspace turns them on (the `contact_finding` settings section) and saves
 * its own key (`/v1/contacts/providers/{provider}/key`, `settings.update`,
 * recent sign-in); a key is never shown back. Without them, people are found
 * from saved pages and addresses checked by the built-in checks.
 */
import { Loading, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { cfw } from "./components/messages.ts";
import { sw } from "../components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { KeySheet } from "../discovery/components/key-sheet.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { ProviderRow } from "../discovery/components/provider-row.tsx";
import { AddressRules } from "./components/address-rules.tsx";
import {
  CONTACT_FINDING_SECTION,
  rulesOf,
  useContactFindingChanges,
  useContactFindingSetting,
  useContactProviders,
  withProvider,
  type ContactFindingRules,
  type ContactProvider,
} from "./queries.ts";

export const Route = createFileRoute("/settings/contact-finding/")({
  component: ContactFindingScreen,
});

function ContactFindingScreen() {
  const providers = useContactProviders();
  const setting = useContactFindingSetting();
  const changes = useContactFindingChanges();
  const [editing, setEditing] = useState<ContactProvider | null>(null);
  const busy =
    changes.saveSetting.isPending || changes.forgetKey.isPending || changes.saveKey.isPending;

  let body;
  if (providers.isPending || setting.isPending)
    body = <Loading shape="list" label={cfw("contactFinding.loading")} />;
  else if (providers.isError || setting.isError)
    body = <ApiProblem area="outsideProviders" error={providers.error ?? setting.error} />;
  else {
    const stored = setting.data.setting;
    const rules = rulesOf(stored.value);
    const save = (next: ContactFindingRules, saved: string) => {
      changes.saveSetting.mutate(
        {
          path: { section: CONTACT_FINDING_SECTION },
          body: { value: { ...next }, version: stored.version },
        },
        { onSuccess: () => toast(saved) },
      );
    };
    body = (
      <>
        <AddressRules rules={rules} busy={busy} onChange={save} />
        <section className="ce-app-settings" aria-label={cfw("contactFinding.providers")}>
          <h2 className="ui-title">{cfw("contactFinding.providers")}</h2>
          <p className="ui-body">{cfw("contactFinding.providersText")}</p>
          <ul className="ce-app-settings__list">
            {providers.data.items.map((provider) => (
              <ProviderRow
                key={provider.provider}
                provider={provider}
                role={cfw(
                  provider.kind === "finder" ? "contactFinding.finder" : "contactFinding.verifier",
                )}
                busy={busy}
                onToggle={(on) => {
                  save(
                    withProvider(rules, provider, on),
                    sw(on ? "outsideProviders.turnedOn" : "outsideProviders.turnedOff", {
                      name: provider.name,
                    }),
                  );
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
        </section>
        <ApiProblem
          area="outsideProviders"
          error={changes.saveSetting.error ?? changes.forgetKey.error}
        />
      </>
    );
  }

  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={cfw("contactFinding.title")} text={cfw("contactFinding.text")} />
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
