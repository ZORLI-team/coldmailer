/** The settings page's way to Settings: tracking domains (F-045). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { tdw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function TrackingSettings() {
  return (
    <section className="ce-app-settings" aria-label={tdw("settings.tracking.heading")}>
      <h2 className="ui-title">{tdw("settings.tracking.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={tdw("settings.trackingDomains.title")}
          text={tdw("settings.trackingDomains.text")}
          action={
            <Button asChild>
              <Link to="/settings/tracking-domains">{tdw("settings.trackingDomains.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
