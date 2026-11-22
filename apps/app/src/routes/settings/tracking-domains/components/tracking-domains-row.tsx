/** The settings page's way to Settings: tracking domains (F-045). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function TrackingSettings() {
  return (
    <section className="ce-app-settings" aria-label={t("settings.tracking.heading")}>
      <h2 className="ui-title">{t("settings.tracking.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={t("settings.trackingDomains.title")}
          text={t("settings.trackingDomains.text")}
          action={
            <Button asChild>
              <Link to="/settings/tracking-domains">{t("settings.trackingDomains.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
