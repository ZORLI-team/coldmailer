// T-061: workspace API keys (AC-F048-3): one workspace and one role each,
// shown once and stored hashed, and accepted by the route registry's guards
// in place of a session. Fake keys and role maps only.
import { API_KEYS_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { apiKeys, auditLog, webhookEndpoints } from "@ce/db";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  call,
  db,
  member,
  provisionedWorkspace,
  ROLES,
  send,
  useWebhooksApi,
  type As,
} from "../webhooks-out/fixtures/webhooks-api.ts";
import { roleMaps } from "./roles.ts";
import { sha256Hex } from "../../platform/digest.ts";
import { parseKey } from "./token.ts";

useWebhooksApi();

interface KeyJson {
  id: string;
  name: string;
  role: string;
  permissions: string[];
  prefix: string;
  revokedAt: number | null;
  lastUsedAt: number | null;
}

async function made(as: As, role = "member", name = "CRM sync") {
  const response = await send("POST", "/v1/api-keys", as, { name, role });
  expect(response.status).toBe(201);
  return response.json<{ key: KeyJson; token: string }>();
}

function withKey(path: string, token: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return call(path, null, { ...init, headers });
}

async function setUp() {
  const workspace = await provisionedWorkspace();
  return { ...workspace, as: member(workspace.workspaceId) };
}

describe("API keys", () => {
  it("AC-F048-3 a key is made for one workspace and role, shown once and stored only as its hash", async () => {
    const { workspaceId, as } = await setUp();
    const { key, token } = await made(as);
    const parsed = parseKey(token);
    expect(parsed).toMatchObject({ workspaceId, keyId: key.id });
    expect(key).toMatchObject({
      name: "CRM sync",
      role: "member",
      permissions: [...ROLES.member].sort(),
      prefix: parsed?.secret.slice(0, 8),
      revokedAt: null,
    });
    const [row] = await db().forWorkspace(workspaceId).select(apiKeys);
    expect(row?.secretHash).toBe(await sha256Hex(parsed?.secret ?? ""));
    const list = await call("/v1/api-keys", as);
    const text = await list.text();
    expect(text).not.toContain(parsed?.secret ?? "missing");
    expect(JSON.parse(text)).toMatchObject({
      items: [{ id: key.id }],
      max: API_KEYS_MAX,
      roles: ["admin", "member", "reviewer"],
    });
    const audit = await db().forWorkspace(workspaceId).select(auditLog);
    expect(JSON.stringify(audit)).not.toContain(parsed?.secret ?? "missing");
    expect(JSON.stringify(row)).not.toContain(parsed?.secret ?? "missing");
    expect(audit.map((entry) => entry.action)).toContain("api_key.created");
  });

  it("AC-F048-3 a key may use only what its role may, in its own workspace", async () => {
    const { workspaceId, as } = await setUp();
    const other = await setUp();
    const memberKey = (await made(as, "member")).token;
    const adminKey = (await made(as, "admin")).token;
    expect((await withKey("/v1/sequences", memberKey)).status).toBe(200);
    const refused = await withKey("/v1/api-keys", memberKey);
    expect(refused.status).toBe(403);
    expect(await errorOf(refused)).toMatchObject({ code: "auth.forbidden" });
    const listed = await withKey("/v1/api-keys", adminKey, {
      headers: { "X-Test-Workspace": other.workspaceId },
    });
    expect(listed.status).toBe(200);
    const body = await listed.json<{ items: KeyJson[]; roles: string[] }>();
    expect(body.items).toHaveLength(2);
    expect(body.roles).toEqual([]);
    expect((await withKey("/v1/webhook-endpoints", adminKey)).status).toBe(200);
    // A key acts as itself: what it changes is recorded as the key, not its maker.
    const added = await send("POST", "/v1/webhook-endpoints", as, {
      url: "https://hooks.brightside.example/in",
      events: ["message.sent"],
    });
    const { endpoint } = await added.json<{ endpoint: { id: string } }>();
    const changed = await withKey(`/v1/webhook-endpoints/${endpoint.id}`, adminKey, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    expect(changed.status).toBe(200);
    const audit = await db().forWorkspace(workspaceId).select(auditLog);
    const adminId = parseKey(adminKey)?.keyId;
    expect(audit.find((entry) => entry.action === "webhook.changed")?.actor).toBe(adminId);
    expect(await db().forWorkspace(other.workspaceId).select(webhookEndpoints)).toEqual([]);
    const [used] = (await db().forWorkspace(workspaceId).select(apiKeys)).filter(
      (row) => row.role === "member",
    );
    expect(used?.lastUsedAt).not.toBeNull();
  });

  it("AC-F048-3 a key never makes keys or does what needs a recent sign-in", async () => {
    const { as } = await setUp();
    const adminKey = (await made(as, "admin")).token;
    const response = await withKey("/v1/api-keys", adminKey, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "another", role: "admin" }),
    });
    expect(response.status).toBe(403);
    expect(await errorOf(response)).toMatchObject({ code: "api_key.sign_in_required" });
  });

  it("CR-123 API-1 a key reads the inbox and the drafts waiting for approval like a session", async () => {
    const { as } = await setUp();
    const adminKey = (await made(as, "admin")).token;
    for (const path of ["/v1/threads", "/v1/threads/counts", "/v1/drafts/waiting"]) {
      const response = await withKey(path, adminKey);
      expect(response.status, path).toBe(200);
    }
  });

  it("CR-123 SEC-3 a key may turn an endpoint off but not move it to another address", async () => {
    const { as } = await setUp();
    const adminKey = (await made(as, "admin")).token;
    const added = await send("POST", "/v1/webhook-endpoints", as, {
      url: "https://hooks.brightside.example/in",
      events: ["message.sent"],
    });
    const { endpoint } = await added.json<{ endpoint: { id: string } }>();
    const patch = (body: object) =>
      withKey(`/v1/webhook-endpoints/${endpoint.id}`, adminKey, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const moved = await patch({ url: "https://collector.elsewhere.example/in" });
    expect(moved.status).toBe(403);
    expect(await errorOf(moved)).toMatchObject({ code: "api_key.sign_in_required" });
    expect((await patch({ enabled: false })).status).toBe(200);
  });

  it("AC-F048-3 revoked, altered, made-up and archived workspaces' keys are refused", async () => {
    const { as } = await setUp();
    const { key, token } = await made(as);
    const altered = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
    const madeUp = token.replace(key.id, newId("key"));
    for (const bad of [altered, madeUp, "cmk.nope", `${token}.extra`]) {
      const response = await withKey("/v1/sequences", bad);
      expect(response.status).toBe(401);
      expect(await errorOf(response)).toMatchObject({ code: "api_key.invalid" });
    }
    const revoked = await send("DELETE", `/v1/api-keys/${key.id}`, as);
    const { key: after } = await revoked.json<{ key: KeyJson }>();
    expect(after.id).toBe(key.id);
    expect(after.revokedAt).not.toBeNull();
    expect((await withKey("/v1/sequences", token)).status).toBe(401);

    const other = await setUp();
    const live = (await made(other.as)).token;
    expect((await withKey("/v1/sequences", live)).status).toBe(200);
    await other.archive();
    expect((await withKey("/v1/sequences", live)).status).toBe(401);
  });

  it("T-061 a key's role must be one the workspace defines, and the workspace holds at most API_KEYS_MAX", async () => {
    const { as } = await setUp();
    const unknown = await send("POST", "/v1/api-keys", as, { name: "x", role: "owner" });
    expect(unknown.status).toBe(400);
    expect(await errorOf(unknown)).toMatchObject({ code: "api_key.unknown_role" });
    const stale = await send(
      "POST",
      "/v1/api-keys",
      { ...as, stale: true },
      { name: "x", role: "member" },
    );
    expect(stale.status).toBe(403);
    for (let index = 0; index < API_KEYS_MAX; index += 1)
      await made(as, "reviewer", `key ${String(index)}`);
    const full = await send("POST", "/v1/api-keys", as, { name: "one more", role: "member" });
    expect(await errorOf(full)).toMatchObject({ code: "api_key.limit_reached" });
    expect((await send("DELETE", `/v1/api-keys/${newId("key")}`, as)).status).toBe(404);
  });
});

describe("roleMaps", () => {
  it("AC-F048-3 a role grants only its maker's own keys, never BuildBase's or the instance's", () => {
    const maps = roleMaps(
      [
        { member: ["resources.read", "campaigns.launch"], admin: ["settings.update"] },
        {
          member: [
            "resources.read",
            "workspace:invite",
            "instance_settings.read",
            "drafts.approve",
          ],
        },
      ],
      ["resources.read", "drafts.approve", "instance_settings.read"],
    );
    expect(maps.roles).toEqual(["admin", "member"]);
    expect(maps.grants("member")).toEqual(["drafts.approve", "resources.read"]);
    expect(maps.grants("admin")).toEqual([]);
    expect(maps.grants("owner")).toBeNull();
    expect(maps.grants("constructor")).toBeNull();
  });

  it("CR-139 the workspace's owner holds every workspace key, so their keys get their role's keys", () => {
    const maps = roleMaps(
      [{ member: ["resources.read", "workspace:invite"], admin: ["settings.update"] }],
      "all",
    );
    expect(maps.grants("member")).toEqual(["resources.read"]);
    expect(maps.grants("admin")).toEqual(["settings.update"]);
  });
});
