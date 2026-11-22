/** The settings page's way to Settings: CRM (F-048, CR-091): the optional HubSpot sync. */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { crw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function CrmSettings() {
  return (
    <section className="ce-app-settings" aria-label={crw("settings.crm.heading")}>
      <h2 className="ui-title">{crw("settings.crm.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={crw("settings.crm.title")}
          text={crw("settings.crm.text")}
          action={
            <Button asChild>
              <Link to="/settings/crm">{crw("settings.crm.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
