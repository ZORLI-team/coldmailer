// T-021: a workspace sees its own provider apps first, then the instance's,
// each by name, so members pick by name (AC-F017-3); the instance admin
// manages the instance's apps without naming a workspace. On local D1.
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  added,
  admin,
  googleApp,
  listed,
  microsoftApp,
  newWorkspace,
  rowsOf,
  send,
  useProviderAppsApi,
  userId,
  type As,
} from "./fixtures/provider-apps-api.ts";

useProviderAppsApi();

const PATH = "/v1/provider-apps";
const INSTANCE = `${PATH}/instance`;

describe("which provider apps a workspace sees", () => {
  it("AC-F017-3 a workspace sees its own apps first, then the instance's, each by name", async () => {
    const instanceAdmin = admin();
    const tag = crypto.randomUUID().slice(0, 6);
    const shared = await added(
      await send("POST", INSTANCE, instanceAdmin, microsoftApp({ name: `A shared ${tag}` })),
    );
    const ws = newWorkspace();
    const as = admin(ws);
    const second = await added(await send("POST", PATH, as, googleApp({ name: "Zeta Google" })));
    const first = await added(await send("POST", PATH, as, googleApp({ name: "Client X Google" })));
    const elsewhere = newWorkspace();
    await added(await send("POST", PATH, admin(elsewhere), googleApp({ name: "Not yours" })));

    const member: As = { workspaceId: ws, userId: userId() };
    const items = await listed(PATH, member);
    const ids = items.map((item) => item.id);
    expect(ids.slice(0, 2)).toEqual([first.id, second.id]);
    expect(items.slice(0, 2).every((item) => item.scope === "workspace")).toBe(true);
    expect(ids).toContain(shared.id);
    expect(items.slice(2).every((item) => item.scope === "instance")).toBe(true);
    expect(items.map((item) => item.name)).not.toContain("Not yours");
    const instanceNames = items.slice(2).map((item) => item.name);
    expect(instanceNames).toEqual([...instanceNames].sort());
  });

  it("AC-F017-3 the instance admin adds an instance app that every workspace sees, edits it, and a workspace cannot", async () => {
    const instanceAdmin = admin();
    const response = await send(
      "POST",
      INSTANCE,
      instanceAdmin,
      googleApp({ name: `Footnote ${crypto.randomUUID()}` }),
    );
    const app = await added(response);
    expect(app.scope).toBe("instance");
    const rows = await rowsOf(null);
    expect(rows.owners).toContainEqual(
      expect.objectContaining({
        resourceType: "provider_app",
        resourceId: app.id,
        scope: "instance",
      }),
    );
    expect(rows.events).toContainEqual(
      expect.objectContaining({
        type: "provider_app.added",
        workspaceId: null,
        payload: { providerAppId: app.id, provider: "google", scope: "instance" },
      }),
    );
    for (const ws of [newWorkspace(), newWorkspace()])
      expect(
        (await listed(PATH, { workspaceId: ws, userId: userId() })).map((item) => item.id),
      ).toContain(app.id);
    expect((await listed(INSTANCE, instanceAdmin)).map((item) => item.id)).toContain(app.id);

    const ws = newWorkspace();
    const notHers = await send("PATCH", `${PATH}/${app.id}`, admin(ws), { disabled: true });
    expect(notHers.status).toBe(404);
    const disabled = await send("PATCH", `${INSTANCE}/${app.id}`, instanceAdmin, {
      disabled: true,
    });
    expect(await disabled.json()).toMatchObject({ providerApp: { disabled: true } });
    const seen = (await listed(PATH, { workspaceId: ws, userId: userId() })).find(
      (item) => item.id === app.id,
    );
    expect(seen?.health).toMatchObject({ status: "disabled", usable: false });
  });

  it("AC-F017-3 a workspace's app is not reachable through the instance routes", async () => {
    const ws = newWorkspace();
    const app = await added(await send("POST", PATH, admin(ws), googleApp()));
    const response = await send("PATCH", `${INSTANCE}/${app.id}`, admin(), { name: "Taken over" });
    expect(response.status).toBe(404);
    expect((await listed(INSTANCE, admin())).map((item) => item.id)).not.toContain(app.id);
    const missing = await send("PATCH", `${PATH}/app_01JD0000000000000000000000`, admin(ws), {
      name: "Nothing",
    });
    expect((await errorOf(missing)).code).toBe("resource.not_found");
  });
});
