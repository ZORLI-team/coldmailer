/**
 * The controls of a settings screen, locked for people without
 * `settings.update` (Members and Reviewers): they read the settings, and a
 * notice says who may change them.
 */
import type { ReactNode } from "react";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { RoleLock } from "../../../components/role-lock.tsx";
import { sw } from "./messages.ts";

export function SettingsLock({ children }: { children: ReactNode }) {
  return (
    <RoleLock
      permission={SETTINGS_UPDATE}
      title={sw("settings.locked.title")}
      text={sw("settings.locked.text")}
    >
      {children}
    </RoleLock>
  );
}
