/**
 * The account and workspace settings that BuildBase's pre-built screens own
 * (AC-F015-4): each row opens the SDK's settings dialog at its section.
 */
import type { WorkspaceSettingsSection } from "@buildbase/sdk/react";
import type { MessageKey } from "../../../messages/index.ts";

export interface BuildBaseScreen {
  readonly section: WorkspaceSettingsSection;
  readonly title: MessageKey;
  readonly text: MessageKey;
}

export interface BuildBaseScreenGroup {
  readonly heading: MessageKey;
  readonly screens: readonly BuildBaseScreen[];
}

export const buildBaseScreens: readonly BuildBaseScreenGroup[] = [
  {
    heading: "settings.account.heading",
    screens: [
      { section: "profile", title: "settings.profile.title", text: "settings.profile.text" },
      { section: "security", title: "settings.security.title", text: "settings.security.text" },
      { section: "devices", title: "settings.devices.title", text: "settings.devices.text" },
      {
        section: "notifications",
        title: "settings.notifications.title",
        text: "settings.notifications.text",
      },
    ],
  },
  {
    heading: "settings.workspace.heading",
    screens: [
      { section: "general", title: "settings.general.title", text: "settings.general.text" },
      { section: "users", title: "settings.members.title", text: "settings.members.text" },
      { section: "subscription", title: "settings.plan.title", text: "settings.plan.text" },
      { section: "usage", title: "settings.usage.title", text: "settings.usage.text" },
    ],
  },
];
