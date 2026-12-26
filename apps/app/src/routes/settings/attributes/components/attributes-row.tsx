/** The settings page's way to Settings: Attributes (CR-127). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { aaw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function AttributesSettings() {
  return (
    <section className="ce-app-settings" aria-label={aaw("settings.attributes.heading")}>
      <h2 className="ui-title">{aaw("settings.attributes.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={aaw("settings.attributes.title")}
          text={aaw("settings.attributes.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.attributes}>{aaw("settings.attributes.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
