/** The settings page's way to Settings: contact finding (CR-074), the rules for found addresses, and automatic approval (CR-241). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { cfw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function ProspectingSettings() {
  return (
    <section className="ce-app-settings" aria-label={cfw("settings.prospecting.heading")}>
      <h2 className="ui-title">{cfw("settings.prospecting.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={cfw("settings.contactFinding.title")}
          text={cfw("settings.contactFinding.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.contactFinding}>{cfw("settings.contactFinding.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={cfw("settings.autoApproval.title")}
          text={cfw("settings.autoApproval.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.autoApproval}>{cfw("settings.autoApproval.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
