/**
 * The workspace switcher at the top of the navigation (F-015 screens:
 * Workspace switcher): the person's BuildBase workspaces, the current one
 * marked, and a way to create another. Switching changes the workspace the
 * API client names and drops answers cached for the old one.
 */
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import {
  Avatar,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
} from "@ce/ui";
import { useState } from "react";
import { initialsOf } from "../../lib/workspace.ts";
import { t } from "../../messages/index.ts";
import { CreateWorkspaceDialog } from "./create-workspace-dialog.tsx";

export function WorkspaceSwitcher() {
  const { workspaces, currentWorkspace, setCurrentWorkspace, loading } = useSaaSWorkspaces();
  const [creating, setCreating] = useState(false);
  const name = currentWorkspace?.name ?? (loading ? t("workspace.loading") : t("workspace.none"));

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="ce-app-switcher">
          <Avatar kind="workspace" initials={initialsOf(currentWorkspace?.name ?? "")} />
          <span className="ce-app-switcher__text">
            <span className="ce-app-switcher__name">{name}</span>
            <span className="ce-app-switcher__hint ui-small">{t("workspace.switch")}</span>
          </span>
          <Icon name="openMenu" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="ce-app-switcher__menu">
          <DropdownMenuLabel>{t("workspace.menuTitle")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={currentWorkspace?._id ?? ""}
            onValueChange={(id) => {
              const next = workspaces.find((workspace) => workspace._id === id);
              if (next !== undefined) setCurrentWorkspace(next);
            }}
          >
            {workspaces.map((workspace) => (
              <DropdownMenuRadioItem key={workspace._id} value={workspace._id}>
                {workspace.name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              setCreating(true);
            }}
          >
            <Icon name="add" />
            {t("workspace.create")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
