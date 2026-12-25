// T-015: the permission keys in docs/permissions.md are exactly the keys the
// routes check, and every protected route checks its key through BuildBase
// (AC-F012-3), in a workspace provisioned by a signed webhook.
import { INSTANCE_PERMISSIONS, WORKSPACE_PERMISSIONS } from "@ce/core/permissions";
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import app from "../../../../index.ts";
import { buildOpenApiDocument } from "../../../openapi/document.ts";
import { useWebhooksApi } from "./fixtures/webhooks-api.ts";

const DOCS = import.meta.glob<string>("../../../../../../../docs/permissions.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

const api = useWebhooksApi();

interface ProtectedRoute {
  method: string;
  path: string;
  permission: string;
}

function protectedRoutes(): ProtectedRoute[] {
  const document = buildOpenApiDocument(app);
  const routes: ProtectedRoute[] = [];
  for (const [path, operations] of Object.entries(document.paths ?? {}))
    for (const [method, operation] of Object.entries(operations)) {
      const permission: unknown = (operation as Record<string, unknown>)["x-permission"];
      if (typeof permission === "string" && permission !== "public")
        routes.push({ method: method.toUpperCase(), path, permission });
    }
  return routes;
}

/** The keys in the first table of docs/permissions.md ("Keys the API checks"). */
function documentedKeys(): string[] {
  const [text] = Object.values(DOCS);
  if (text === undefined) throw new Error("docs/permissions.md is missing");
  const section = text.split("## Keys the API checks")[1]?.split("\n## ")[0] ?? "";
  return [...section.matchAll(/^\| `([a-z_.]+)` +\|/gm)].map((match) => match[1] ?? "");
}

const concrete = (path: string) => path.replace(/\{[^}]+\}/g, "unknown");

describe("docs/permissions.md", () => {
  it("AC-F012-3 lists exactly the permission keys the routes check", () => {
    const used = [...new Set(protectedRoutes().map((route) => route.permission))].sort();
    expect(used.length).toBeGreaterThan(0);
    expect([...documentedKeys()].sort()).toEqual(used);
  });

  it("AC-F012-3 lists exactly the keys of @ce/core/permissions", () => {
    const keys = [...WORKSPACE_PERMISSIONS, ...INSTANCE_PERMISSIONS];
    expect([...documentedKeys()].sort()).toEqual([...keys].sort());
  });
});

/** The walk below grows with every route the API adds (T-040: 4 s of the default 5 s when idle). */
const EVERY_ROUTE_MS = 30_000;

describe("every protected route", () => {
  it(
    "AC-F012-3 checks its key through BuildBase: refused without it, let through with it",
    async () => {
      const routes = protectedRoutes();
      const admin = api.fake.addUser({ email: `admin-${crypto.randomUUID()}@example.com` });
      const adminSession = (await api.signIn(admin)).sessionId; // the instance admin
      for (const route of routes) {
        const seeded = seedWorkspace(api.fake, {
          name: `Keys ${route.permission}`,
          owner: { email: `owner-${crypto.randomUUID()}@example.com` },
          members: [
            { email: `granted-${crypto.randomUUID()}@example.com`, role: "editor" },
            { email: `refused-${crypto.randomUUID()}@example.com`, role: "viewer" },
          ],
          permissions: { editor: [route.permission], viewer: [] },
        });
        await api.send("workspace.created", { workspace: seeded.workspace });
        const [, granted, refused] = [...seeded.members.values()];
        if (granted === undefined || refused === undefined) throw new Error("seed failed");
        const instance = route.permission.startsWith("instance_");
        const call = async (session: string) =>
          api.call(concrete(route.path), session, {
            method: route.method,
            workspace: seeded.workspace._id,
            headers: { "Content-Type": "application/json" },
            body: route.method === "GET" ? null : "{}",
          });

        const asked = () => api.fake.requestsTo(`/workspaces/${seeded.workspace._id}`).length;
        const before = asked();
        const no = await call((await api.signIn(refused)).sessionId);
        expect([route.permission, no.status]).toEqual([route.permission, 403]);
        expect(await no.json()).toMatchObject({
          error: { code: "auth.forbidden", details: { permission: route.permission } },
        });
        // A workspace key is answered by BuildBase; an instance key by setup's instance admins.
        expect([route.permission, asked() > before]).toEqual([route.permission, !instance]);

        const yes = await call(instance ? adminSession : (await api.signIn(granted)).sessionId);
        expect([route.permission, [401, 403].includes(yes.status)]).toEqual([
          route.permission,
          false,
        ]);
      }
    },
    EVERY_ROUTE_MS,
  );
});
