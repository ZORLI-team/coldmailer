/**
 * The settings page's way to the outside providers that help find
 * prospects (D-013): Settings: discovery (CR-071) and Settings: contact
 * finding (CR-074). Both are off until the workspace adds its own keys.
 */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function ProspectingSettings() {
  return (
    <section className="ce-app-settings" aria-label={t("settings.prospecting.heading")}>
      <h2 className="ui-title">{t("settings.prospecting.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={t("settings.discovery.title")}
          text={t("settings.discovery.text")}
          action={
            <Button asChild>
              <Link to="/settings/discovery">{t("settings.discovery.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={t("settings.contactFinding.title")}
          text={t("settings.contactFinding.text")}
          action={
            <Button asChild>
              <Link to="/settings/contact-finding">{t("settings.contactFinding.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
