/** The settings page's way to Settings: booked meetings (CR-158). */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { bkw } from "./messages.ts";
import { SettingsRow } from "../../components/settings-row.tsx";

export function BookingSettings() {
  return (
    <section className="ce-app-settings" aria-label={bkw("settings.booking.heading")}>
      <h2 className="ui-title">{bkw("settings.booking.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={bkw("settings.booking.title")}
          text={bkw("settings.booking.text")}
          action={
            <Button asChild>
              <Link to="/settings/booking">{bkw("settings.booking.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
