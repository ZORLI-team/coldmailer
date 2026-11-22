// T-078: the provisioning backfill (F-012, CR-027) end to end on local D1:
// POST /v1/provisioning/backfill provisions the BuildBase workspaces no
// webhook provisioned, read with the service credential (the org API token as
// the Bearer) from the fake BuildBase (CR-009: the org token on this route is
// assumed; the real server answers 401, which is buildbase.api_token_refused).
import { RECENT_SIGNIN_FOR_SENSITIVE_MINUTES } from "@ce/core/constants";
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import {
  BACKFILL_KEY_PREFIX,
  isWorkspaceActive,
  storedWorkspace,
} from "../../../platform/provisioning/index.ts";
import { errorOf } from "../../fixtures/http.ts";
import { CORRELATION_HEADER } from "../../middleware/correlation.ts";
import { instanceRows, workspaceRows } from "../webhooks/buildbase/fixtures/webhooks-api.ts";
import {
  BACKFILL_PATH,
  db,
  provisioned,
  shapeOf,
  useBackfillApi,
} from "./fixtures/backfill-api.ts";

const api = useBackfillApi();
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

describe("POST /v1/provisioning/backfill", () => {
  it("AC-F012-1 T-078 provisions each workspace no webhook provisioned, exactly as workspace.created does", async () => {
    const { admin } = await api.sessions();
    const [first, second, viaWebhook] = [api.workspace(), api.workspace(), api.workspace()];
    await api.send("workspace.created", { workspace: viaWebhook });
    await api.call(BACKFILL_PATH, null, { method: "POST" }); // refused: nothing changes
    const marksBefore = (await instanceRows()).marks.length;

    const response = await api.backfill(admin);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ provisioned: 2, skipped: 1 });

    for (const ws of [first, second]) {
      const stored = await provisioned(ws._id);
      expect(stored.record).toEqual({
        buildBaseWorkspaceId: ws._id,
        status: "active",
        provisionedAt: api.clock.now(),
        archivedAt: null,
      });
      expect(await isWorkspaceActive(db(), stored.workspaceId)).toBe(true);
      // The same records, audit entry and single workspace.provisioned as the webhook's.
      expect(await shapeOf(ws._id)).toEqual(await shapeOf(viaWebhook._id));
    }
    const instance = await instanceRows();
    expect(instance.directory).toHaveLength(3);
    expect(instance.marks.length - marksBefore).toBe(2);
    expect(instance.marks.map((mark) => mark.eventId)).toEqual(
      expect.arrayContaining([
        `${BACKFILL_KEY_PREFIX}${first._id}`,
        `${BACKFILL_KEY_PREFIX}${second._id}`,
      ]),
    );
  });

  it("AC-F012-1 T-078 members can act in a backfilled workspace", async () => {
    const owner = api.fake.addUser({ email: `admin-${crypto.randomUUID()}@example.com` });
    const admin = (await api.signIn(owner)).sessionId;
    const seeded = seedWorkspace(api.fake, {
      name: "Before the secret",
      owner: { email: `owner-${crypto.randomUUID()}@example.com` },
      members: [{ email: `editor-${crypto.randomUUID()}@example.com`, role: "editor" }],
      permissions: { editor: ["events.read"] },
    });
    const editor = [...seeded.members.values()][1];
    if (editor === undefined) throw new Error("seed failed");
    const { sessionId } = await api.signIn(editor);
    const events = () => api.call("/v1/events", sessionId, { workspace: seeded.workspace._id });
    expect(await storedWorkspace(db(), seeded.workspace._id)).toBeNull();

    expect((await api.backfill(admin)).status).toBe(200);
    expect(await storedWorkspace(db(), seeded.workspace._id)).not.toBeNull();
    expect((await events()).status).toBe(200);
  });

  it("T-078 leaves provisioned and archived workspaces unchanged, and a second run changes nothing", async () => {
    const { admin } = await api.sessions();
    const [active, archived, fresh] = [api.workspace(), api.workspace(), api.workspace()];
    await api.send("workspace.created", { workspace: active });
    await api.send("workspace.created", { workspace: archived });
    await api.send("workspace.deleted", { workspace: archived });
    const before = {
      active: await shapeOf(active._id),
      archived: await shapeOf(archived._id),
      activeStored: await provisioned(active._id),
      archivedStored: await provisioned(archived._id),
    };
    api.clock.advance(MS_PER_SECOND);

    expect(await (await api.backfill(admin)).json()).toEqual({ provisioned: 1, skipped: 2 });
    expect(await provisioned(active._id)).toEqual(before.activeStored);
    expect(await provisioned(archived._id)).toEqual(before.archivedStored);
    expect(await shapeOf(active._id)).toEqual(before.active);
    expect(await shapeOf(archived._id)).toEqual(before.archived);
    expect((await provisioned(archived._id)).record.status).toBe("archived");

    const after = await instanceRows();
    const freshRows = await workspaceRows((await provisioned(fresh._id)).workspaceId);
    expect(await (await api.backfill(admin)).json()).toEqual({ provisioned: 0, skipped: 3 });
    const again = await instanceRows();
    expect(again.directory).toEqual(after.directory);
    expect(again.marks).toEqual(after.marks);
    expect(await workspaceRows((await provisioned(fresh._id)).workspaceId)).toEqual(freshRows);
  });

  it("AC-F012-1 CL-EVENT-03 T-078 provisions exactly once when a webhook arrives at the same time", async () => {
    const { admin } = await api.sessions();
    const racing = api.workspace();
    const signed = await Promise.all([
      api.sign("workspace.created", { workspace: racing }),
      api.sign("workspace.created", { workspace: racing }),
    ]);
    const [run, ...deliveries] = await Promise.all([
      api.backfill(admin),
      ...signed.map((delivery) => api.deliver(delivery)),
    ]);
    const result = await run.json<{ provisioned: number; skipped: number }>();
    const outcomes = await Promise.all(
      deliveries.map(async (answer) => (await answer.json<{ outcome: string }>()).outcome),
    );
    const provisionings =
      result.provisioned + outcomes.filter((outcome) => outcome === "provisioned").length;
    expect(provisionings).toBe(1);
    expect(result.provisioned + result.skipped).toBe(1);

    const instance = await instanceRows();
    expect(instance.directory).toHaveLength(1);
    const { workspaceId } = await provisioned(racing._id);
    const rows = await workspaceRows(workspaceId);
    expect(rows.settings).toHaveLength(1);
    expect(rows.audit).toHaveLength(1);
    expect(rows.events.filter((row) => row.type === "workspace.provisioned")).toHaveLength(1);
  });

  it("CL-EVENT-04 T-078 the events carry the request's correlation id", async () => {
    const { admin } = await api.sessions();
    const ws = api.workspace();
    const response = await api.backfill(admin);
    const correlationId = response.headers.get(CORRELATION_HEADER);
    expect(correlationId).toMatch(/^cor_/);
    const { workspaceId } = await provisioned(ws._id);
    const [event] = (await workspaceRows(workspaceId)).events;
    expect(event).toMatchObject({ correlationId, actor: "buildbase", subject: workspaceId });
  });

  it("T-078 lists the workspaces with the service credential, never a person's", async () => {
    const { admin } = await api.sessions();
    api.workspace();
    const listedBefore = api.fake.requestsTo("/api/v1/public/workspaces").length;
    expect((await api.backfill(admin)).status).toBe(200);
    const lists = api.fake
      .requestsTo("/api/v1/public/workspaces")
      .slice(listedBefore)
      .filter((request) => request.path === "/api/v1/public/workspaces");
    expect(lists).toHaveLength(1);
    // The org API token swapped for a service session (token exchange), never a person's.
    const sessionId = lists[0]?.sessionId;
    expect(sessionId).toBeDefined();
    expect(api.fake.state.sessions.get(sessionId ?? "")?.kind).toBe("service");
  });

  it("T-078 answers 503 and provisions nothing when BuildBase refuses the org API token; the next run works", async () => {
    const { admin } = await api.sessions();
    const ws = api.workspace();
    expect((await api.backfill(admin)).status).toBe(200); // caches the service credential
    const later = api.workspace();
    // BuildBase ends the service session and refuses the token (as when it is revoked).
    const token = api.fake.config.apiToken;
    for (const session of api.fake.state.sessions.values())
      if (session.kind === "service") session.revoked = true;
    api.fake.config.apiToken = `${token}-revoked`;
    try {
      const response = await api.backfill(admin);
      expect(response.status).toBe(503);
      expect(await errorOf(response)).toMatchObject({
        code: "buildbase.api_token_refused",
        details: { service: "buildbase", check: "workspace_list", status: 401 },
      });
      expect(await storedWorkspace(db(), later._id)).toBeNull();
    } finally {
      api.fake.config.apiToken = token;
    }

    expect(await (await api.backfill(admin)).json()).toEqual({ provisioned: 1, skipped: 1 });
    expect((await provisioned(later._id)).workspaceId).not.toBe(
      (await provisioned(ws._id)).workspaceId,
    );
  });

  it("CL-SEC-01 T-078 needs instance_settings.update and a recent sign-in", async () => {
    const { admin, member } = await api.sessions();
    const ws = api.workspace();
    expect((await api.backfill(null)).status).toBe(401);
    const refused = await api.backfill(member);
    expect(refused.status).toBe(403);
    expect(await errorOf(refused)).toMatchObject({
      code: "auth.forbidden",
      details: { permission: "instance_settings.update" },
    });
    api.clock.advance(RECENT_SIGNIN_FOR_SENSITIVE_MINUTES * MS_PER_MINUTE + MS_PER_SECOND);
    const stale = await api.backfill(admin);
    expect(stale.status).toBe(403);
    expect((await errorOf(stale)).code).toBe("auth.recent_sign_in_required");
    expect(await storedWorkspace(db(), ws._id)).toBeNull();
  });

  it("CL-SEC-02 T-078 logs counts only: no session id, token or secret", async () => {
    const { admin } = await api.sessions();
    api.workspace();
    await api.backfill(admin);
    const finished = api.logs.find((log) => log.line["msg"] === "provisioning backfill finished");
    expect(finished?.line).toMatchObject({ provisioned: 1, skipped: 0 });
    const logged = JSON.stringify(api.logs);
    for (const session of api.fake.state.sessions.keys()) expect(logged).not.toContain(session);
    expect(logged).not.toContain(api.fake.config.apiToken);
    expect(logged).not.toContain(api.fake.config.webhookSecret);
  });
});
