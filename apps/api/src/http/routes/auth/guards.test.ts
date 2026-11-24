// T-014: the permission and recent sign-in guards the route registry runs, and
// the session-based caller resolver, with a fake BuildBase (F-011, CL-SEC-01).
import { RECENT_SIGNIN_FOR_SENSITIVE_MINUTES, SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { createRoute, z } from "@hono/zod-openapi";
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../fixtures/http.ts";
import { defineRoute, register } from "../../registry.ts";
import type { Api } from "../../types.ts";
import { callerOf } from "../events/caller.ts";
import { provision, useAuthApi } from "./fixtures/auth-api.ts";

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

const okSchema = z.object({ workspaceId: z.string() });
const callerSchema = z.object({ userId: z.string(), workspace: z.string() });

/** A sensitive test route, as connect mailbox, export and sending rules will be. */
function addSensitiveRoute(target: Api): void {
  register(target, "/v1/test", [
    defineRoute({
      permission: "mailboxes.connect",
      recentSignIn: true,
      route: createRoute({
        method: "post",
        path: "/sensitive",
        responses: {
          200: { description: "Done", content: { "application/json": { schema: okSchema } } },
        },
      }),
      handler: async (c) => c.json({ workspaceId: (await callerOf(c)).workspaceId }, 200),
    }),
    defineRoute({
      permission: "public",
      route: createRoute({
        method: "get",
        path: "/caller",
        responses: {
          200: { description: "Caller", content: { "application/json": { schema: callerSchema } } },
        },
      }),
      handler: async (c) => {
        const caller = await callerOf(c);
        let workspace: string;
        try {
          workspace = caller.workspaceId;
        } catch (error) {
          workspace = error instanceof AppError ? error.code : "not an AppError";
        }
        return c.json({ userId: caller.userId ?? "", workspace }, 200);
      },
    }),
  ]);
}

const api = useAuthApi({ extend: addSensitiveRoute });

/** A workspace in the fake: an owner, an editor who may read events, and a viewer who may not. */
async function team() {
  const seeded = seedWorkspace(api.fake, {
    name: `Team ${crypto.randomUUID()}`,
    owner: { email: `owner-${crypto.randomUUID()}@example.com` },
    members: [
      { email: `editor-${crypto.randomUUID()}@example.com`, role: "editor" },
      { email: `viewer-${crypto.randomUUID()}@example.com`, role: "viewer" },
    ],
    permissions: { editor: ["events.read", "mailboxes.connect"], viewer: ["settings.read"] },
  });
  const [owner, editor, viewer] = [...seeded.members.values()];
  if (owner === undefined || editor === undefined || viewer === undefined)
    throw new Error("seed failed");
  const workspaceId = provision(api, seeded.workspace._id);
  const sessions = {
    owner: (await api.signIn(owner)).sessionId,
    editor: (await api.signIn(editor)).sessionId,
    viewer: (await api.signIn(viewer)).sessionId,
  };
  return { buildBaseId: seeded.workspace._id, workspaceId, sessions };
}

const listEvents = (session: string | null, workspace?: string) =>
  api.call("/v1/events", session, workspace === undefined ? {} : { workspace });

describe("requirePermission", () => {
  it("AC-F011-2 CL-SEC-01 a protected route answers 401 without a live session", async () => {
    const { buildBaseId } = await team();
    for (const session of [null, "unknown-session"]) {
      const response = await listEvents(session, buildBaseId);
      expect(response.status).toBe(401);
      expect((await errorOf(response)).code).toBe("auth.signed_out");
    }
  });

  it("AC-F011-2 checks the workspace permission with BuildBase, at most once per SESSION_CACHE_SECONDS", async () => {
    const { buildBaseId, sessions } = await team();
    const reads = () => api.fake.requestsTo(`/workspaces/${buildBaseId}`).length;
    const before = reads();
    expect((await listEvents(sessions.editor, buildBaseId)).status).toBe(200);
    expect((await listEvents(sessions.editor, buildBaseId)).status).toBe(200);
    // One check is one read: BuildBase's own answer for the person (CR-116).
    expect(reads()).toBe(before + 1);
    expect(api.fake.requestsTo(`/workspaces/${buildBaseId}/permissions/me`)).toHaveLength(1);
    api.clock.advance(SESSION_CACHE_SECONDS * MS_PER_SECOND);
    expect((await listEvents(sessions.editor, buildBaseId)).status).toBe(200);
    expect(reads()).toBe(before + 2);
  });

  it("CL-SEC-01 refuses a member without the permission, and someone who is not a member", async () => {
    const { buildBaseId, sessions } = await team();
    const viewer = await listEvents(sessions.viewer, buildBaseId);
    expect(viewer.status).toBe(403);
    expect(await errorOf(viewer)).toMatchObject({
      code: "auth.forbidden",
      details: { permission: "events.read" },
    });
    const other = await team();
    expect((await listEvents(other.sessions.owner, buildBaseId)).status).toBe(403);
    // The workspace's creator holds every permission the organisation defines.
    expect((await listEvents(sessions.owner, buildBaseId)).status).toBe(200);
  });

  it("CR-123 FLOW-7 a member whose role holds none of our keys is told why", async () => {
    const { buildBaseId, sessions } = await team();
    expect(
      (await errorOf(await listEvents(sessions.viewer, buildBaseId))).details,
    ).not.toHaveProperty("reason");
    const seeded = seedWorkspace(api.fake, {
      name: `Unset ${crypto.randomUUID()}`,
      owner: { email: `owner-${crypto.randomUUID()}@example.com` },
      members: [{ email: `member-${crypto.randomUUID()}@example.com`, role: "editor" }],
      permissions: {},
    });
    provision(api, seeded.workspace._id);
    const member = [...seeded.members.values()][1];
    if (member === undefined) throw new Error("seed failed");
    const refused = await listEvents((await api.signIn(member)).sessionId, seeded.workspace._id);
    expect(refused.status).toBe(403);
    expect(await errorOf(refused)).toMatchObject({
      code: "auth.forbidden",
      details: { permission: "events.read", reason: "no_permission_keys" },
    });
  });

  it("CR-123 UI-4 GET /v1/auth/access answers the person's own role and keys in the workspace", async () => {
    const { buildBaseId, sessions } = await team();
    const read = async (session: string) =>
      (await api.call("/v1/auth/access", session, { workspace: buildBaseId })).json<{
        access: { role: string | null; isOwner: boolean; permissions: string[] };
      }>();
    expect(await read(sessions.editor)).toEqual({
      access: { role: "editor", isOwner: false, permissions: ["events.read", "mailboxes.connect"] },
    });
    expect((await read(sessions.owner)).access.isOwner).toBe(true);
    expect((await api.call("/v1/auth/access", sessions.viewer)).status).toBe(400);
  });

  it("CL-SEC-01 a workspace route needs the workspace named, in BuildBase's id format", async () => {
    const { sessions } = await team();
    const missing = await listEvents(sessions.editor);
    expect(missing.status).toBe(400);
    expect((await errorOf(missing)).code).toBe("auth.workspace_required");
    const malformed = await listEvents(sessions.editor, "ws_not-buildbase");
    expect(malformed.status).toBe(400);
    expect((await errorOf(malformed)).code).toBe("validation.invalid_input");
  });

  it("a workspace that is not provisioned yet cannot be acted in", async () => {
    const { buildBaseId, sessions } = await team();
    api.provisioned.delete(buildBaseId);
    const response = await listEvents(sessions.editor, buildBaseId);
    expect(response.status).toBe(403);
    expect((await errorOf(response)).code).toBe("auth.workspace_not_provisioned");
  });

  it("CL-SEC-01 instance permissions need an instance admin, not a workspace role", async () => {
    const { sessions } = await team();
    const read = (session: string) => api.call("/v1/settings/setup/instance", session);
    // The team's owner signed in first after setup, so they are the instance admin.
    expect((await read(sessions.owner)).status).toBe(404); // allowed in; the setup section is not a settings section
    const editor = await read(sessions.editor);
    expect(editor.status).toBe(403);
    expect((await errorOf(editor)).details).toEqual({ permission: "instance_settings.read" });
  });
});

describe("requireRecentSignIn", () => {
  const sensitive = (session: string, workspace: string) =>
    api.call("/v1/test/sensitive", session, { method: "POST", workspace });

  it("AC-F011-4 sensitive routes require a sign-in within RECENT_SIGNIN_FOR_SENSITIVE_MINUTES", async () => {
    const { buildBaseId, workspaceId, sessions } = await team();
    const fresh = await sensitive(sessions.editor, buildBaseId);
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toEqual({ workspaceId });

    api.clock.advance(RECENT_SIGNIN_FOR_SENSITIVE_MINUTES * MS_PER_MINUTE + 1);
    const stale = await sensitive(sessions.editor, buildBaseId);
    expect(stale.status).toBe(403);
    expect((await errorOf(stale)).code).toBe("auth.recent_sign_in_required");
    // The same person is still signed in for everything else.
    expect((await listEvents(sessions.editor, buildBaseId)).status).toBe(200);

    const editor = [...api.fake.state.sessions.values()].find(
      (s) => s.sessionId === sessions.editor,
    );
    const user = api.fake.state.users.get(editor?.userId ?? "");
    if (user === undefined) throw new Error("no editor");
    const again = await api.signIn(user);
    expect((await sensitive(again.sessionId, buildBaseId)).status).toBe(200);
  });

  it("AC-F011-4 the permission is checked as well, and the route is marked in the API document", async () => {
    const { buildBaseId, sessions } = await team();
    expect((await sensitive(sessions.viewer, buildBaseId)).status).toBe(403);
    const document = await (
      await api.call("/openapi.json", null)
    ).json<{
      paths: Record<string, Record<string, Record<string, unknown>>>;
    }>();
    expect(document.paths["/v1/test/sensitive"]?.post?.["x-recent-sign-in"]).toBe(true);
    expect(document.paths["/v1/events"]?.get?.["x-recent-sign-in"]).toBeUndefined();
  });
});

describe("the caller resolver", () => {
  const caller = (session: string | null, workspace?: string) =>
    api.call("/v1/test/caller", session, workspace === undefined ? {} : { workspace });

  it("AC-F011-2 the caller is the signed-in person, in our workspace for the one the request names", async () => {
    const { buildBaseId, workspaceId, sessions } = await team();
    const editor = [...api.fake.state.sessions.values()].find(
      (s) => s.sessionId === sessions.editor,
    );
    const response = await caller(sessions.editor, buildBaseId);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ userId: editor?.userId, workspace: workspaceId });
    expect((await caller(null, buildBaseId)).status).toBe(401);
  });

  it("CL-SEC-01 a caller has no workspace unless the request names one they belong to and it is provisioned", async () => {
    const { buildBaseId, sessions } = await team();
    const other = await team();
    const workspaceOf = async (session: string, workspace?: string) =>
      (await (await caller(session, workspace)).json<{ workspace: string }>()).workspace;
    expect(await workspaceOf(sessions.editor)).toBe("auth.workspace_required");
    expect(await workspaceOf(sessions.editor, other.buildBaseId)).toBe("auth.forbidden");
    api.provisioned.delete(buildBaseId);
    expect(await workspaceOf(sessions.editor, buildBaseId)).toBe("auth.workspace_not_provisioned");
  });
});
