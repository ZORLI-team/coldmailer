/** The theme switch: light, dark or the system's choice, on this device. */
import { SegmentedControl } from "@ce/ui";
import { THEME_CHOICES, useTheme } from "../../../lib/theme.tsx";
import { t } from "../../../messages/index.ts";
import { sw } from "./messages.ts";
import { THEME_LABELS } from "../../../components/layout/user-menu.tsx";

export function AppearanceSettings() {
  const { choice, setChoice } = useTheme();
  return (
    <section className="ce-app-settings" aria-label={sw("settings.appearance.heading")}>
      <h2 className="ui-title">{sw("settings.appearance.heading")}</h2>
      <p className="ui-small">{sw("settings.appearance.text")}</p>
      <SegmentedControl
        label={t("theme.label")}
        options={THEME_CHOICES.map((value) => ({ value, label: t(THEME_LABELS[value]) }))}
        value={choice}
        onValueChange={setChoice}
      />
    </section>
  );
}
