/** The account and workspace rows; each opens BuildBase's own screen (AC-F015-4). */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { Button } from "@ce/ui";
import { sw } from "./messages.ts";
import { buildBaseScreens } from "./sections.ts";
import { SettingsRow } from "./settings-row.tsx";

export function BuildBaseSettings() {
  const { openWorkspaceSettings } = useSaaSAuth();
  return buildBaseScreens.map((group) => (
    <section key={group.heading} className="ce-app-settings" aria-label={sw(group.heading)}>
      <h2 className="ui-title">{sw(group.heading)}</h2>
      <ul className="ce-app-settings__list">
        {group.screens.map((screen) => (
          <SettingsRow
            key={screen.section}
            title={sw(screen.title)}
            text={sw(screen.text)}
            action={
              <Button
                aria-label={sw("settings.openNamed", { name: sw(screen.title) })}
                onClick={() => {
                  openWorkspaceSettings(screen.section);
                }}
              >
                {sw("settings.open")}
              </Button>
            }
          />
        ))}
      </ul>
    </section>
  ));
}
