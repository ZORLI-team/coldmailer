/** The settings page's way to the provider apps screen (F-017). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export const PROVIDER_APPS_PATH = "/settings/provider-apps";

export function ProviderAppsSettings() {
  return (
    <section className="ce-app-settings" aria-label={t("settings.mailboxes.heading")}>
      <h2 className="ui-title">{t("settings.mailboxes.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={t("settings.providerApps.title")}
          text={t("settings.providerApps.text")}
          action={
            <Button asChild>
              <Link to={PROVIDER_APPS_PATH}>{t("settings.providerApps.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
