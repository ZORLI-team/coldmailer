/** The account and workspace rows; each opens BuildBase's own screen (AC-F015-4). */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { Button } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { buildBaseScreens } from "./sections.ts";
import { SettingsRow } from "./settings-row.tsx";

export function BuildBaseSettings() {
  const { openWorkspaceSettings } = useSaaSAuth();
  return buildBaseScreens.map((group) => (
    <section key={group.heading} className="ce-app-settings" aria-label={t(group.heading)}>
      <h2 className="ui-title">{t(group.heading)}</h2>
      <ul className="ce-app-settings__list">
        {group.screens.map((screen) => (
          <SettingsRow
            key={screen.section}
            title={t(screen.title)}
            text={t(screen.text)}
            action={
              <Button
                aria-label={t("settings.openNamed", { name: t(screen.title) })}
                onClick={() => {
                  openWorkspaceSettings(screen.section);
                }}
              >
                {t("settings.open")}
              </Button>
            }
          />
        ))}
      </ul>
    </section>
  ));
}
