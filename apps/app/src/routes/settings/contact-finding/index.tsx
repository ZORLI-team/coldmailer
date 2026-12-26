/**
 * `/settings/contact-finding` (F-039, AC-F039-3; CR-074): which found
 * addresses may be enrolled (risky ones, free mail), kept in the
 * `contact_finding` settings section. People are found on saved pages and
 * their addresses checked by the built-in checks.
 */
import { Loading, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { cfw } from "./components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { AddressRules } from "./components/address-rules.tsx";
import {
  CONTACT_FINDING_SECTION,
  rulesOf,
  useContactFindingSetting,
  useSaveContactFinding,
} from "./queries.ts";

export const Route = createFileRoute("/settings/contact-finding/")({
  component: ContactFindingScreen,
});

function ContactFindingScreen() {
  const setting = useContactFindingSetting();
  const saving = useSaveContactFinding();

  let body;
  if (setting.isPending) body = <Loading shape="list" label={cfw("contactFinding.loading")} />;
  else if (setting.isLoadingError)
    body = <ApiProblem area="contactFinding" error={setting.error} />;
  else {
    const stored = setting.data.setting;
    body = (
      <>
        <AddressRules
          rules={rulesOf(stored.value)}
          busy={saving.isPending}
          onChange={(next, saved) => {
            saving.mutate(
              {
                path: { section: CONTACT_FINDING_SECTION },
                body: { value: { ...next }, version: stored.version },
              },
              { onSuccess: () => toast(saved) },
            );
          }}
        />
        <ApiProblem area="contactFinding" error={saving.error} />
      </>
    );
  }

  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={cfw("contactFinding.title")} text={cfw("contactFinding.text")} />
      <SettingsLock>{body}</SettingsLock>
    </div>
  );
}
