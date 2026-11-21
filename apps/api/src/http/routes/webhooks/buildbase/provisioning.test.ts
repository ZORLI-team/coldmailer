// T-015: workspaces provisioned and archived from signed BuildBase webhooks
// (F-012), end to end through POST /v1/webhooks/buildbase on local D1.
import { seedWorkspace } from "@ce/testing/seed";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../../events/runtime.ts";
import {
  directoryEntry,
  isWorkspaceActive,
  storedWorkspace,
} from "../../../../platform/provisioning/index.ts";
import { errorOf } from "../../../fixtures/http.ts";
import { CORRELATION_HEADER } from "../../../middleware/correlation.ts";
import { instanceRows, useWebhooksApi, workspaceRows } from "./fixtures/webhooks-api.ts";

const api = useWebhooksApi();
const db = () => createEventRuntime(env).db;

/** A workspace in the fake BuildBase: an owner (instance admin, signed in first) and an editor. */
function team() {
  const seeded = seedWorkspace(api.fake, {
    name: `Team ${crypto.randomUUID()}`,
    owner: { email: `owner-${crypto.randomUUID()}@example.com` },
    members: [{ email: `editor-${crypto.randomUUID()}@example.com`, role: "editor" }],
    permissions: { editor: ["events.read"] },
  });
  const [owner, editor] = [...seeded.members.values()];
  if (owner === undefined || editor === undefined) throw new Error("seed failed");
  return { buildBaseId: seeded.workspace._id, workspace: seeded.workspace, owner, editor };
}

async function provisioned(buildBaseId: string) {
  const stored = await storedWorkspace(db(), buildBaseId);
  if (stored === null) throw new Error("not provisioned");
  return stored;
}

describe("workspace.created", () => {
  it("AC-F012-1 a verified workspace.created provisions the workspace's settings and defaults", async () => {
    const { buildBaseId, workspace } = team();
    const response = await api.send("workspace.created", { workspace });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "provisioned" });

    const stored = await provisioned(buildBaseId);
    expect(stored.record).toEqual({
      buildBaseWorkspaceId: buildBaseId,
      status: "active",
      provisionedAt: api.clock.now(),
      archivedAt: null,
    });
    expect(await isWorkspaceActive(db(), stored.workspaceId)).toBe(true);
    const rows = await workspaceRows(stored.workspaceId);
    expect(rows.settings.map((row) => [row.section, row.version])).toEqual([["workspace", 1]]);
    expect(rows.audit.map((row) => [row.actor, row.action])).toEqual([
      ["buildbase", "workspace.provisioned"],
    ]);
    expect(rows.events.map((row) => [row.type, row.version, row.payload])).toEqual([
      ["workspace.provisioned", 1, { workspaceId: stored.workspaceId }],
    ]);
  });

  it("AC-F012-1 provisions exactly once, however often and however it is delivered", async () => {
    const { buildBaseId, workspace } = team();
    const signed = await api.sign("workspace.created", { workspaceId: buildBaseId });
    expect(await (await api.deliver(signed)).json()).toMatchObject({ outcome: "provisioned" });
    // BuildBase retries with the same delivery id; a second delivery of the same event changes nothing.
    expect(await (await api.deliver(signed)).json()).toMatchObject({ outcome: "duplicate" });
    const again = await api.send("workspace.created", { workspace });
    expect(await again.json()).toMatchObject({ outcome: "unchanged" });

    const stored = await provisioned(buildBaseId);
    const rows = await workspaceRows(stored.workspaceId);
    expect(rows.settings).toHaveLength(1);
    expect(rows.events.filter((row) => row.type === "workspace.provisioned")).toHaveLength(1);
    const instance = await instanceRows();
    expect(instance.directory.map((row) => row.value)).toEqual([
      { workspaceId: stored.workspaceId },
    ]);
  });

  it("AC-F012-1 two deliveries at the same time provision one workspace", async () => {
    const { buildBaseId, workspace } = team();
    const deliveries = await Promise.all([
      api.sign("workspace.created", { workspace }),
      api.sign("workspace.created", { workspace }),
      api.sign("workspace.created", { workspace }),
    ]);
    const answers = await Promise.all(deliveries.map((signed) => api.deliver(signed)));
    const outcomes = await Promise.all(
      answers.map(async (answer) => (await answer.json<{ outcome: string }>()).outcome),
    );
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    expect(outcomes.filter((outcome) => outcome === "provisioned")).toHaveLength(1);
    const instance = await instanceRows();
    expect(instance.directory).toHaveLength(1);
    const stored = await provisioned(buildBaseId);
    expect((await workspaceRows(stored.workspaceId)).events).toHaveLength(1);
  });

  it("AC-F012-1 CR-109 a member's first request provisions a workspace no webhook provisioned, exactly once", async () => {
    const { buildBaseId, workspace, owner, editor } = team();
    await api.signIn(owner);
    const { sessionId } = await api.signIn(editor);
    const events = () => api.call("/v1/events", sessionId, { workspace: buildBaseId });
    // BuildBase confirmed the membership with the person's own session, so it is provisioned now.
    expect((await events()).status).toBe(200);
    const stored = await provisioned(buildBaseId);
    expect((await workspaceRows(stored.workspaceId)).events.map((row) => row.type)).toEqual([
      "workspace.provisioned",
    ]);
    expect((await events()).status).toBe(200);
    // The webhook arriving later changes nothing.
    expect(await (await api.send("workspace.created", { workspace })).json()).toMatchObject({
      outcome: "unchanged",
    });
    expect((await workspaceRows(stored.workspaceId)).events).toHaveLength(1);
  });

  it("CL-EVENT-04 the events carry the delivery's correlation id", async () => {
    const { buildBaseId, workspace } = team();
    const response = await api.send("workspace.created", { workspace });
    const correlationId = response.headers.get(CORRELATION_HEADER);
    const stored = await provisioned(buildBaseId);
    const [event] = (await workspaceRows(stored.workspaceId)).events;
    expect(event).toMatchObject({ correlationId, actor: "buildbase", subject: stored.workspaceId });
  });
});

describe("workspace.deleted", () => {
  it("AC-F012-2 archives the workspace and stops its work: no request can act in it any more", async () => {
    const { buildBaseId, workspace, owner, editor } = team();
    await api.signIn(owner);
    const { sessionId } = await api.signIn(editor);
    await api.send("workspace.created", { workspace });
    const { workspaceId } = await provisioned(buildBaseId);
    api.clock.advance(1000);

    const response = await api.send("workspace.deleted", { workspace });
    expect(await response.json()).toEqual({ received: true, outcome: "archived" });
    const stored = await provisioned(buildBaseId);
    expect(stored).toMatchObject({
      workspaceId,
      version: 2,
      record: { status: "archived", archivedAt: api.clock.now() },
    });
    // Mailboxes, sequences and research ask this before acting, and handle workspace.archived.
    expect(await isWorkspaceActive(db(), workspaceId)).toBe(false);
    const rows = await workspaceRows(workspaceId);
    expect(rows.events.map((row) => [row.type, row.payload])).toEqual([
      ["workspace.provisioned", { workspaceId }],
      ["workspace.archived", { workspaceId }],
    ]);
    expect(rows.audit.map((row) => row.action)).toEqual([
      "workspace.provisioned",
      "workspace.archived",
    ]);
    const refused = await api.call("/v1/events", sessionId, { workspace: buildBaseId });
    expect(refused.status).toBe(403);
    expect((await errorOf(refused)).code).toBe("auth.workspace_not_provisioned");
    // The directory keeps the id, so the workspace is never provisioned again.
    expect(await directoryEntry(db(), buildBaseId)).toBe(workspaceId);
    expect(await (await api.send("workspace.created", { workspace })).json()).toMatchObject({
      outcome: "unchanged",
    });
  });

  it("AC-F012-2 archives once; a workspace we never provisioned is ignored", async () => {
    const { workspace } = team();
    await api.send("workspace.created", { workspace });
    await api.send("workspace.deleted", { workspace });
    const twice = await api.send("workspace.deleted", { workspace });
    expect(await twice.json()).toMatchObject({ outcome: "unchanged" });
    const stored = await provisioned(workspace._id);
    const events = (await workspaceRows(stored.workspaceId)).events;
    expect(events.filter((row) => row.type === "workspace.archived")).toHaveLength(1);

    const unknown = team();
    const ignored = await api.send("workspace.deleted", { workspaceId: unknown.buildBaseId });
    expect(await ignored.json()).toMatchObject({ outcome: "ignored" });
    expect(await storedWorkspace(db(), unknown.buildBaseId)).toBeNull();
  });
});
