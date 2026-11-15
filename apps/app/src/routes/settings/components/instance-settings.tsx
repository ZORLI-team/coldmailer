/**
 * For instance admins only: a way back to first-run setup, to change
 * BuildBase's details or its webhook secret (AC-F009-4). Others see nothing.
 */
import { useReadSession } from "@ce/client";
import { Button, Skeleton } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { SETUP_PATH } from "../../../config/public-paths.ts";
import { t } from "../../../messages/index.ts";
import { SettingsRow } from "./settings-row.tsx";

export function InstanceSettings() {
  const session = useReadSession();
  if (session.isPending) return <Skeleton className="ce-app-skeleton--row" />;
  if (session.isError || !session.data.session.instanceAdmin) return null;
  return (
    <section className="ce-app-settings" aria-label={t("settings.instance.heading")}>
      <h2 className="ui-title">{t("settings.instance.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={t("settings.setup.title")}
          text={t("settings.setup.text")}
          action={
            <Button asChild>
              <Link to={SETUP_PATH}>{t("settings.setup.action")}</Link>
            </Button>
          }
        />
      </ul>
    </section>
  );
}
