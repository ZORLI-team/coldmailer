/** The settings page's way to Settings: models (F-026). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export const MODELS_PATH = "/settings/models";

export function ModelsSettings() {
  return (
    <section className="ce-app-settings" aria-label={t("settings.ai.heading")}>
      <h2 className="ui-title">{t("settings.ai.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={t("settings.models.title")}
          text={t("settings.models.text")}
          action={
            <Button asChild>
              <Link to={MODELS_PATH}>{t("settings.models.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
