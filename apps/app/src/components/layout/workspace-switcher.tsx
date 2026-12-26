/**
 * The workspace switcher at the top of the navigation (F-015 screens:
 * Workspace switcher). BuildBase's own `WorkspaceSwitcher` owns the menu:
 * listing, switching and creating workspaces happen in BuildBase's dialogs,
 * never in ours (D-002); only the trigger is drawn here, in the app's style.
 * Switching changes the workspace the API client names and drops answers
 * cached for the old one (WorkspaceSync).
 */
import { WorkspaceSwitcher as BuildBaseWorkspaceSwitcher } from "@buildbase/sdk/react";
import { Avatar, Icon } from "@ce/ui";
import { initialsOf } from "../../lib/workspace.ts";
import { useWorkspacesFailed } from "../../lib/workspace-chosen.ts";
import { t } from "../../messages/index.ts";
import { st } from "./messages.ts";

export function WorkspaceSwitcher() {
  const failed = useWorkspacesFailed();
  return (
    <BuildBaseWorkspaceSwitcher
      trigger={(isLoading, currentWorkspace) => {
        const name =
          currentWorkspace?.name ??
          (isLoading
            ? t("workspace.loading")
            : failed
              ? st("workspaces.failed.name")
              : t("workspace.none"));
        return (
          <span className="ce-app-switcher">
            <Avatar kind="workspace" initials={initialsOf(currentWorkspace?.name ?? "")} />
            <span className="ce-app-switcher__text">
              <span className="ce-app-switcher__name">{name}</span>
              <span className="ce-app-switcher__hint ui-small">{t("workspace.switch")}</span>
            </span>
            <Icon name="openMenu" />
          </span>
        );
      }}
    />
  );
}
