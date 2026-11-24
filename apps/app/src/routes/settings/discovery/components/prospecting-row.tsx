/**
 * The settings page's way to the outside providers that help find
 * prospects (D-013): Settings: discovery (CR-071) and Settings: contact
 * finding (CR-074). Both are off until the workspace adds its own keys.
 */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { diw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function ProspectingSettings() {
  return (
    <section className="ce-app-settings" aria-label={diw("settings.prospecting.heading")}>
      <h2 className="ui-title">{diw("settings.prospecting.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={diw("settings.discovery.title")}
          text={diw("settings.discovery.text")}
          action={
            <Button asChild>
              <Link to="/settings/discovery">{diw("settings.discovery.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={diw("settings.contactFinding.title")}
          text={diw("settings.contactFinding.text")}
          action={
            <Button asChild>
              <Link to="/settings/contact-finding">{diw("settings.contactFinding.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
