// T-012: the settings API, `GET/PUT /v1/settings/{section}` and its instance
// counterpart, on local D1 and KV (AC-F010-1..4).
import { newId } from "@ce/core/ids";
import { asc, auditLog, createDatabase, outboxEvents, settings } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { outreachSection } from "../../../platform/settings/fixtures/sections.ts";
import {
  kvSettingsCache,
  settingsSections,
  type SettingRecord,
} from "../../../platform/settings/index.ts";
import { errorOf } from "../../fixtures/http.ts";
import { call, checked, put, useSettingsApi } from "./fixtures/settings-api.ts";
import { WORKSPACE_SECTIONS } from "./schemas.ts";

useSettingsApi();

const db = createDatabase(env.DB);
const used: string[] = [];
const member = () => {
  const workspaceId = newId("ws");
  used.push(workspaceId);
  return { workspaceId, userId: "usr_alice" };
};
afterEach(async () => {
  const scopes = [db.forInstance(), ...used.map((id) => db.forWorkspace(id))];
  await db.batch(
    scopes.flatMap((scope) => [
      scope.delete(settings),
      scope.delete(auditLog),
      scope.delete(outboxEvents),
    ]),
  );
  const cache = kvSettingsCache(env.CACHE);
  await Promise.all(
    ["instance", ...used].flatMap((account) =>
      ["test_outreach", "test_platform"].map((section) => cache.clear(account, section)),
    ),
  );
  used.length = 0;
});

const setting = async (response: Response) =>
  (await response.json<{ setting: SettingRecord }>()).setting;
const outreach = (changes: Record<string, unknown> = {}) => ({
  ...outreachSection.defaults,
  ...changes,
});

describe("the section names in the API document", () => {
  it("CR-165 name every workspace section, and only ones there are", () => {
    const registered = settingsSections
      .list()
      .filter(({ key, scope }) => scope === "workspace" && !key.startsWith("test_"))
      .map(({ key }) => key);
    expect([...WORKSPACE_SECTIONS]).toEqual(registered.toSorted());
  });
});

describe("GET and PUT /v1/settings/{section}", () => {
  it("AC-F010-1 reads a section's default, scope and version 0, and 404s an unknown one", async () => {
    const caller = member();
    const response = await call("/v1/settings/test_outreach", caller);
    expect(response.status).toBe(200);
    expect(await setting(response)).toMatchObject({
      section: "test_outreach",
      scope: "workspace",
      source: "default",
      version: 0,
      value: outreachSection.defaults,
    });
    expect(checked).toContain("settings.read");
    const missing = await call("/v1/settings/nope", caller);
    expect(missing.status).toBe(404);
    const error = await errorOf(missing);
    expect(error.code).toBe("setting.unknown_section");
    expect(error.message).toContain("send_window");
    expect((await call("/v1/settings/Not-A-Section", caller)).status).toBe(400);
  });

  it("AC-F010-2 a change bumps the version, emits setting.changed and is read back at once", async () => {
    const caller = member();
    await call("/v1/settings/test_outreach", caller);
    const changed = await put("/v1/settings/test_outreach", caller, {
      value: outreach({ signOff: "Cheers" }),
      version: 0,
    });
    expect(changed.status).toBe(200);
    expect(await setting(changed)).toMatchObject({
      version: 1,
      source: "workspace",
      updatedBy: "usr_alice",
    });
    expect(checked).toContain("settings.update");
    expect((await setting(await call("/v1/settings/test_outreach", caller))).value["signOff"]).toBe(
      "Cheers",
    );
    // Another workspace still reads the default.
    expect(await setting(await call("/v1/settings/test_outreach", member()))).toMatchObject({
      source: "default",
      version: 0,
    });
    const events = await db.forWorkspace(caller.workspaceId).select(outboxEvents);
    expect(events).toMatchObject([
      {
        type: "setting.changed",
        actor: "usr_alice",
        payload: { scope: "workspace", section: "test_outreach", version: 1 },
      },
    ]);
    const stale = await put("/v1/settings/test_outreach", caller, {
      value: outreach(),
      version: 0,
    });
    expect(stale.status).toBe(409);
    expect((await errorOf(stale)).code).toBe("resource.conflict");
  });

  it("AC-F010-3 refuses a workspace override past the instance limit, until the instance raises it", async () => {
    const caller = member();
    const value = outreach({ dailySends: outreachSection.defaults.dailySends + 5 });
    const over = await put("/v1/settings/test_outreach", caller, { value, version: 0 });
    expect(over.status).toBe(422);
    expect(await errorOf(over)).toMatchObject({
      code: "setting.over_limit",
      details: { fields: ["dailySends"] },
    });

    const raised = await put("/v1/settings/test_outreach/instance", caller, { value, version: 0 });
    expect(raised.status).toBe(200);
    expect(checked).toContain("instance_settings.update");
    expect((await put("/v1/settings/test_outreach", caller, { value, version: 0 })).status).toBe(
      200,
    );
    const instance = await call("/v1/settings/test_outreach/instance", caller);
    expect(await setting(instance)).toMatchObject({ layer: "instance", version: 1, value });
    expect(checked).toContain("instance_settings.read");
    const wrongScope = await put("/v1/settings/test_platform", caller, {
      value: { maintenance: true, banner: "" },
      version: 0,
    });
    expect(wrongScope.status).toBe(409);
  });

  it("AC-F010-4 every change through the API is audited with the caller, before and after", async () => {
    const caller = member();
    await put("/v1/settings/test_outreach", caller, {
      value: outreach({ notes: "hidden remark" }),
      version: 0,
    });
    const rows = await db
      .forWorkspace(caller.workspaceId)
      .select(auditLog, { orderBy: [asc(auditLog.seq)] });
    expect(rows).toMatchObject([
      {
        actor: "usr_alice",
        action: "setting.changed",
        before: null,
        after: { version: 1, value: { notes: "[redacted]" } },
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain("hidden remark");
  });

  it("AC-F010-1 refuses a body that does not match, and every route needs a caller", async () => {
    const caller = member();
    const bad = await put("/v1/settings/test_outreach", caller, {
      value: { dailySends: -1 },
      version: 0,
    });
    expect(bad.status).toBe(400);
    expect((await put("/v1/settings/test_outreach", caller, { version: 0 })).status).toBe(400);
    const anonymous = { workspaceId: caller.workspaceId };
    expect(
      (await put("/v1/settings/test_outreach", anonymous, { value: outreach(), version: 0 }))
        .status,
    ).toBe(401);
    for (const path of ["/v1/settings/test_outreach", "/v1/settings/test_outreach/instance"]) {
      expect((await call(path, null)).status).toBe(401);
      expect((await put(path, null, { value: outreach(), version: 0 })).status).toBe(401);
    }
  });
});
