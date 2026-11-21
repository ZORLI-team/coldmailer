// T-021: provider_app.added and provider_app.broken are registered events
// (CL-EVENT-01, CL-EVENT-02); a break is recorded exactly once, with the
// report's correlation and causation ids (CL-EVENT-03, CL-EVENT-04), and new
// credentials clear it (AC-F017-4).
import { findEvent, isRegistered } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  added,
  admin,
  googleApp,
  listed,
  microsoftApp,
  newWorkspace,
  reportBroken,
  rowsOf,
  send,
  useProviderAppsApi,
} from "./fixtures/provider-apps-api.ts";

useProviderAppsApi();

const PATH = "/v1/provider-apps";

describe("provider app events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers provider_app.added and provider_app.broken with strict id-only payloads", () => {
    const providerAppId = newId("app");
    const cases = [
      ["provider_app.added", { providerAppId, provider: "google", scope: "workspace" }],
      ["provider_app.broken", { providerAppId, provider: "microsoft", reason: "invalid_client" }],
    ] as const;
    for (const [type, payload] of cases) {
      const definition = findEvent(type, 1);
      expect(definition, type).toBeDefined();
      if (definition === undefined) continue;
      expect(isRegistered(definition)).toBe(true);
      expect(definition.schema.safeParse(payload).success).toBe(true);
      expect(definition.schema.safeParse({ ...payload, clientSecret: "x" }).success).toBe(false);
      expect(definition.schema.safeParse({ ...payload, providerAppId: newId("ws") }).success).toBe(
        false,
      );
    }
  });

  it("AC-F017-4 CL-EVENT-03 CL-EVENT-04 marks an app Broken once, with the report's ids", async () => {
    const ws = newWorkspace();
    const app = await added(await send("POST", PATH, admin(ws), microsoftApp()));
    const correlationId = newId("cor");
    const causationId = newId("evt");
    const outcomes = await Promise.all([
      reportBroken(ws, app.id, { correlationId, causationId }),
      reportBroken(ws, app.id, { correlationId, causationId }),
    ]);
    expect(outcomes.filter(Boolean)).toHaveLength(1);
    expect(await reportBroken(ws, app.id)).toBe(false);
    const rows = await rowsOf(ws);
    const broken = rows.events.filter((event) => event.type === "provider_app.broken");
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatchObject({
      workspaceId: ws,
      subject: `provider_app:${app.id}`,
      correlationId,
      causationId,
      payload: { providerAppId: app.id, provider: "microsoft", reason: "invalid_client" },
    });
    expect(rows.audit.filter((entry) => entry.action === "provider_app.broken")).toHaveLength(1);
    expect(rows.apps[0]?.brokenAt).not.toBeNull();
  });

  it("AC-F017-4 a new client secret clears Broken, and a later break is reported again", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const app = await added(await send("POST", PATH, as, googleApp()));
    expect(await reportBroken(ws, app.id)).toBe(true);
    const renamed = await send("PATCH", `${PATH}/${app.id}`, as, { name: "Still broken" });
    expect(await renamed.json()).toMatchObject({ providerApp: { health: { status: "broken" } } });
    const fixed = await send("PATCH", `${PATH}/${app.id}`, as, {
      clientSecret: `GOCSPX-fake-${crypto.randomUUID()}`,
    });
    expect(await fixed.json()).toMatchObject({
      providerApp: { brokenAt: null, health: { status: "active", usable: true } },
    });
    expect(await reportBroken(ws, app.id)).toBe(true);
    const events = (await rowsOf(ws)).events.filter(
      (event) => event.type === "provider_app.broken",
    );
    expect(events).toHaveLength(2);
  });

  it("CL-EVENT-03 marks an instance app Broken for every workspace", async () => {
    const app = await added(await send("POST", `${PATH}/instance`, admin(), googleApp()));
    expect(await reportBroken(null, app.id)).toBe(true);
    const seen = (await listed(PATH, admin(newWorkspace()))).find((item) => item.id === app.id);
    expect(seen?.health.status).toBe("broken");
    const events = (await rowsOf(null)).events.filter(
      (event) =>
        event.type === "provider_app.broken" &&
        (event.payload as { providerAppId: string }).providerAppId === app.id,
    );
    expect(events).toHaveLength(1);
    await expect(reportBroken(null, newId("app"))).rejects.toMatchObject({
      code: "resource.not_found",
    });
  });
});
