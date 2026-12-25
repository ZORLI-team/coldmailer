/**
 * The controls of a settings screen, locked for people without
 * `settings.update` (Members and Reviewers): they read the settings, a
 * notice says who may change them, and a disabled fieldset turns off every
 * button, field and switch inside. Links stay usable.
 */
import { Notice } from "@ce/ui";
import type { ReactNode } from "react";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { sw } from "./messages.ts";

export function SettingsLock({ children }: { children: ReactNode }) {
  const may = useHolds(SETTINGS_UPDATE);
  if (may !== false) return <>{children}</>;
  return (
    <>
      <Notice title={sw("settings.locked.title")}>{sw("settings.locked.text")}</Notice>
      <fieldset disabled className="ce-app-locked">
        {children}
      </fieldset>
    </>
  );
}
