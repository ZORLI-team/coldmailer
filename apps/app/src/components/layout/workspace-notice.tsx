/**
 * Why a page has nothing to show when no workspace is open (CR-225): the
 * list of workspaces could not be read, which offers to read it again, or
 * the person has none yet, which leads to Home, where the first is made.
 */
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { Button, Notice } from "@ce/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useNoWorkspace, useWorkspacesFailed } from "../../lib/workspace-chosen.ts";
import { st } from "./messages.ts";

export function WorkspaceNotice() {
  const { fetchWorkspaces, loading } = useSaaSWorkspaces();
  const failed = useWorkspacesFailed();
  const none = useNoWorkspace();
  const atHome = useRouterState({
    select: ({ location }) => location.pathname === APP_ROUTES.home,
  });
  if (failed)
    return (
      <div className="ce-app-page">
        <Notice
          tone="caution"
          role="alert"
          title={st("workspaces.failed.title")}
          actions={
            <Button busy={loading} onClick={() => void fetchWorkspaces()}>
              {st("workspaces.failed.retry")}
            </Button>
          }
        >
          {st("workspaces.failed.text")}
        </Notice>
      </div>
    );
  if (!none || atHome) return null;
  return (
    <div className="ce-app-page">
      <Notice
        title={st("workspaces.none.title")}
        actions={
          <Button asChild>
            <Link to={APP_ROUTES.home}>{st("workspaces.none.action")}</Link>
          </Button>
        }
      >
        {st("workspaces.none.text")}
      </Notice>
    </div>
  );
}
