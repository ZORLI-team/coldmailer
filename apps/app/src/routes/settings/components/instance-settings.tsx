/**
 * For instance admins only: the deployment screen, to change and test every
 * setup section after setup (T-087), and a way back to first-run setup
 * (AC-F009-4). Others see nothing.
 */
import { useReadSession } from "@ce/client";
import { Button, Loading } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { SETUP_PATH } from "../../../config/public-paths.ts";
import { sw } from "./messages.ts";
import { SettingsRow } from "./settings-row.tsx";

export function InstanceSettings() {
  const session = useReadSession();
  if (session.isPending) return <Loading shape="row" label={sw("settings.instance.heading")} />;
  if (session.isError || !session.data.session.instanceAdmin) return null;
  return (
    <section className="ce-app-settings" aria-label={sw("settings.instance.heading")}>
      <h2 className="ui-title">{sw("settings.instance.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={sw("settings.deployment.title")}
          text={sw("settings.deployment.text")}
          action={
            <Button asChild>
              <Link to={APP_ROUTES.deployment}>{sw("settings.deployment.action")}</Link>
            </Button>
          }
        />
        <SettingsRow
          title={sw("settings.setup.title")}
          text={sw("settings.setup.text")}
          action={
            <Button asChild>
              <Link to={SETUP_PATH}>{sw("settings.setup.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
