/** The settings page's way to Settings: developers (F-048): webhooks and API keys. */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function DevelopersSettings() {
  return (
    <section className="ce-app-settings" aria-label={t("settings.developers.heading")}>
      <h2 className="ui-title">{t("settings.developers.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={t("settings.developers.title")}
          text={t("settings.developers.text")}
          action={
            <Button asChild>
              <Link to="/settings/developers">{t("settings.developers.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
