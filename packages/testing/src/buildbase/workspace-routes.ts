import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import type { FakeCore, FakeEnv } from "./core.ts";
import { readBody, refuse } from "./core.ts";
import type { FakeWorkspace } from "./state.ts";
import { memberRole, membersOf } from "./state.ts";

const notificationBody = z.object({
  event: z.string().min(1),
  userId: z.string().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

/** The roles every fake workspace offers, as BuildBase's console sets them. */
export const FAKE_ROLES = ["admin", "editor", "viewer"];

/**
 * Workspaces, members, org settings and notifications, under `/api/v1/public`.
 * The SDK's `permissions.check` and `resolve` work these out from the
 * workspace, its members and the org settings, so the fake serves those.
 */
export function workspaceRoutes(core: FakeCore): Hono<FakeEnv> {
  const app = new Hono<FakeEnv>();

  app.get("/workspaces", (c) => {
    const session = c.get("session");
    const all = [...core.state.workspaces.values()];
    if (session.kind === "service") return c.json(all);
    return c.json(all.filter((ws) => memberRole(core.state, ws._id, session.userId ?? "")));
  });

  app.get("/workspaces/:id", (c) => {
    const found = reachable(core, c);
    return found instanceof Response ? found : c.json(found);
  });

  app.get("/workspaces/:id/users", (c) => {
    const found = reachable(core, c);
    return found instanceof Response ? found : c.json(membersOf(core.state, found._id));
  });

  app.post("/workspaces/:id/notifications/send", async (c) => {
    const found = reachable(core, c);
    if (found instanceof Response) return found;
    const body = await readBody(c, notificationBody);
    if (!body) return refuse(c, 400, "Invalid notification");
    const members = membersOf(core.state, found._id).map((member) => member.user._id);
    const recipients =
      body.userId === undefined ? members : members.filter((id) => id === body.userId);
    core.state.notifications.push({
      workspaceId: found._id,
      event: body.event,
      ...(body.userId === undefined ? {} : { userId: body.userId }),
      ...(body.data === undefined ? {} : { data: body.data }),
      recipients,
      at: core.clock.now(),
    });
    const sent = recipients.length > 0;
    return c.json({
      sent,
      channels: { email: sent, push: false },
      notifiedCount: recipients.length,
      ...(sent ? {} : { reason: "no_recipients" }),
    });
  });

  app.get("/:orgId/settings", (c) => {
    if (c.req.param("orgId") !== core.config.orgId) return refuse(c, 404, "Unknown organization");
    return c.json({
      workspace: {
        roles: FAKE_ROLES,
        defaultRole: "viewer",
        mode: "platform",
        canCreateWorkspace: true,
        canInviteMembers: "admin-only",
        customPermissions: customPermissions(core),
        showSwitcher: true,
        maxWorkspaces: 0,
        maxWorkspaceUsers: 0,
        maxWorkspacesPerUser: 0,
        autoCreateFirst: false,
      },
    });
  });

  return app;
}

/**
 * The workspace in `:id` if the session may reach it: a service session
 * reaches every workspace, a person only those they belong to.
 */
export function reachable(core: FakeCore, c: Context<FakeEnv>): FakeWorkspace | Response {
  const workspace = core.state.workspaces.get(c.req.param("id") ?? "");
  if (!workspace) return refuse(c, 404, "Workspace not found");
  const session = c.get("session");
  if (session.kind === "service") return workspace;
  if (!memberRole(core.state, workspace._id, session.userId ?? "")) {
    return refuse(c, 403, "Not a member of this workspace");
  }
  return workspace;
}

/** Every custom permission any workspace grants, as the console would list them. */
function customPermissions(core: FakeCore): { key: string; label: string }[] {
  const keys = new Set<string>();
  for (const workspace of core.state.workspaces.values()) {
    for (const permissions of Object.values(workspace.permissions)) {
      for (const key of permissions) if (!key.startsWith("workspace:")) keys.add(key);
    }
  }
  return [...keys].sort().map((key) => ({ key, label: key }));
}
