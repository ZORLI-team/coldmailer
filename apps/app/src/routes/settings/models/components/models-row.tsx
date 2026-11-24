/** The settings page's way to Settings: models (F-026). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { mow } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export const MODELS_PATH = "/settings/models";

export function ModelsSettings() {
  return (
    <section className="ce-app-settings" aria-label={mow("settings.ai.heading")}>
      <h2 className="ui-title">{mow("settings.ai.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={mow("settings.models.title")}
          text={mow("settings.models.text")}
          action={
            <Button asChild>
              <Link to={MODELS_PATH}>{mow("settings.models.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
