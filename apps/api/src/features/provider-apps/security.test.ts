// T-021: every provider app route names its permission and the changes need
// a recent sign-in (CL-SEC-01); a client secret never reaches an answer, a
// log or the audit log (CL-SEC-02).
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { providerAppRoutes } from "./http/index.ts";
import {
  added,
  admin,
  call,
  checked,
  directLogs,
  googleApp,
  logs,
  newWorkspace,
  reportBroken,
  rowsOf,
  send,
  useProviderAppsApi,
} from "./fixtures/provider-apps-api.ts";

useProviderAppsApi();

const PATH = "/v1/provider-apps";

describe("provider app routes and secrets", () => {
  it("CL-SEC-01 each route names its permission, and every change needs a recent sign-in", () => {
    const routes = providerAppRoutes.map((route) => [
      `${route.method.toUpperCase()} ${route.path}`,
      route.permission,
      route.recentSignIn,
    ]);
    expect(routes).toEqual([
      ["GET /instance", "instance_settings.read", false],
      ["POST /instance", "instance_settings.update", true],
      ["PATCH /instance/{id}", "instance_settings.update", true],
      ["GET /", "settings.read", false],
      ["POST /", "settings.update", true],
      ["PATCH /{id}", "settings.update", true],
    ]);
  });

  it("CL-SEC-01 refuses a caller without the permission or a recent sign-in, changing nothing", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const before = checked.length;
    const denied = await send("POST", PATH, { ...as, deny: "settings.update" }, googleApp());
    expect(denied.status).toBe(403);
    expect(checked.slice(before)).toEqual(["settings.update"]);
    const stale = await send("POST", PATH, { ...as, stale: true }, googleApp());
    expect((await errorOf(stale)).code).toBe("auth.recent_sign_in_required");
    const instance = await send(
      "POST",
      `${PATH}/instance`,
      { ...admin(), deny: "instance_settings.update" },
      googleApp(),
    );
    expect(instance.status).toBe(403);
    expect((await call(PATH, null)).status).toBe(400);
    const rows = await rowsOf(ws);
    expect(rows.apps).toEqual([]);
    expect(rows.secrets).toEqual([]);
    const app = await added(await send("POST", PATH, as, googleApp()));
    const staleEdit = await send(
      "PATCH",
      `${PATH}/${app.id}`,
      { ...as, stale: true },
      { disabled: true },
    );
    expect(staleEdit.status).toBe(403);
    expect((await rowsOf(ws)).apps[0]?.disabledAt).toBeNull();
  });

  it("CL-SEC-02 the client secret never reaches an answer, a log line or the audit log", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const body = googleApp();
    const app = await added(await send("POST", PATH, as, body));
    const replaced = `GOCSPX-fake-${crypto.randomUUID()}`;
    const edit = await send("PATCH", `${PATH}/${app.id}`, as, { clientSecret: replaced });
    await reportBroken(ws, app.id);
    const answers = [JSON.stringify(app), await edit.text(), await (await call(PATH, as)).text()];
    const stored = await rowsOf(ws);
    const seen = [
      ...answers,
      JSON.stringify(logs),
      JSON.stringify(directLogs),
      JSON.stringify(stored.audit),
      JSON.stringify(stored.events),
      JSON.stringify(stored.apps),
    ].join("\n");
    for (const secret of [body.clientSecret, replaced]) expect(seen).not.toContain(secret);
  });
});
