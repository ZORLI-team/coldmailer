/** The settings page's way to the provider apps screen (F-017). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { paw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export const PROVIDER_APPS_PATH = APP_ROUTES.providerApps;

export function ProviderAppsSettings() {
  return (
    <section className="ce-app-settings" aria-label={paw("settings.mailboxes.heading")}>
      <h2 className="ui-title">{paw("settings.mailboxes.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={paw("settings.providerApps.title")}
          text={paw("settings.providerApps.text")}
          action={
            <Button asChild>
              <Link to={PROVIDER_APPS_PATH}>{paw("settings.providerApps.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
