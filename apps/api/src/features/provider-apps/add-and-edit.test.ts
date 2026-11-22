// T-021: admins add, edit and disable provider apps; secrets go to the vault
// and show masked (AC-F017-1); the console shows the redirect URI and, for
// Google, the optional Pub/Sub topic (AC-F017-2). On local D1.
import { PROVIDER_APPS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { CORRELATION_HEADER } from "../../http/middleware/correlation.ts";
import {
  added,
  admin,
  call,
  googleApp,
  microsoftApp,
  newWorkspace,
  rowsOf,
  send,
  useProviderAppsApi,
} from "./fixtures/provider-apps-api.ts";

useProviderAppsApi();

const PATH = "/v1/provider-apps";

describe("adding and editing provider apps", () => {
  it("AC-F017-1 adds a Google app: the secret goes to the vault and shows masked", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const body = googleApp({ name: "Brightside Google" });
    const response = await send("POST", PATH, as, body);
    const text = await response.clone().text();
    const app = await added(response);
    expect(app).toMatchObject({
      name: "Brightside Google",
      provider: "google",
      scope: "workspace",
      clientId: body.clientId,
      audience: "internal",
      disabled: false,
      health: { status: "active", usable: true, mailboxes: 0, refreshFailures: 0 },
    });
    expect(app.id).toMatch(/^app_/);
    expect(app.secretMasked).toBe(`••••${body.clientSecret.slice(-4)}`);
    expect(text).not.toContain(body.clientSecret);

    const rows = await rowsOf(ws);
    expect(rows.apps).toHaveLength(1);
    expect(JSON.stringify(rows.apps)).not.toContain(body.clientSecret);
    expect(rows.secrets).toHaveLength(1);
    expect(rows.secrets[0]?.name).toBe(`provider_app.${app.id.toLowerCase()}.client_secret`);
    expect(rows.secrets[0]?.ciphertext).not.toContain(body.clientSecret);
    expect(rows.owners).toMatchObject([
      { resourceType: "provider_app", resourceId: app.id, scope: "shared", ownerId: as.userId },
    ]);
    const audit = rows.audit.find((entry) => entry.action === "provider_app.added");
    expect(audit).toMatchObject({ actor: as.userId, subject: `provider_app:${app.id}` });
    expect(JSON.stringify(rows.audit)).not.toContain(body.clientSecret);
    expect(rows.events.map((event) => event.type)).toEqual(["provider_app.added"]);
    expect(rows.events[0]).toMatchObject({
      workspaceId: ws,
      subject: `provider_app:${app.id}`,
      actor: as.userId,
      correlationId: response.headers.get(CORRELATION_HEADER),
      payload: { providerAppId: app.id, provider: "google", scope: "workspace" },
    });
  });

  it("AC-F017-1 edits an app: a new name and a new secret, replaced in the vault and audited", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const app = await added(await send("POST", PATH, as, microsoftApp({ name: "Footnote" })));
    const secret = `fake~${crypto.randomUUID()}`;
    const response = await send("PATCH", `${PATH}/${app.id}`, as, {
      name: "Footnote Microsoft",
      clientSecret: secret,
      secretExpiresOn: "2027-05-31",
    });
    expect(response.status).toBe(200);
    const { providerApp } = await response.json<{ providerApp: typeof app }>();
    expect(providerApp).toMatchObject({
      id: app.id,
      name: "Footnote Microsoft",
      secretMasked: `••••${secret.slice(-4)}`,
      secretExpiresOn: "2027-05-31",
    });
    const rows = await rowsOf(ws);
    expect(rows.secrets).toHaveLength(1);
    expect(rows.audit.map((entry) => entry.action)).toEqual([
      "secret.stored",
      "provider_app.added",
      "secret.replaced",
      "provider_app.changed",
    ]);
    expect(rows.audit[3]).toMatchObject({
      before: { name: "Footnote", secretExpiresOn: null },
      after: { name: "Footnote Microsoft", secretExpiresOn: "2027-05-31" },
    });
    expect(JSON.stringify(rows.audit)).not.toContain(secret);
    expect(rows.events.map((event) => event.type)).toEqual(["provider_app.added"]);
  });

  it("AC-F017-1 disables and enables an app; a disabled app is not usable", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const app = await added(await send("POST", PATH, as, googleApp()));
    const off = await send("PATCH", `${PATH}/${app.id}`, as, { disabled: true });
    expect(await off.json()).toMatchObject({
      providerApp: { disabled: true, health: { status: "disabled", usable: false } },
    });
    const on = await send("PATCH", `${PATH}/${app.id}`, as, { disabled: false });
    expect(await on.json()).toMatchObject({
      providerApp: { disabled: false, health: { status: "active", usable: true } },
    });
    const actions = (await rowsOf(ws)).audit.map((entry) => entry.action);
    expect(actions.slice(-2)).toEqual(["provider_app.disabled", "provider_app.enabled"]);
  });

  it("AC-F017-1 refuses details that do not fit the provider, and a name already taken", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const misfits = [
      googleApp({ audience: "multi_tenant" }),
      googleApp({ audience: "external" }),
      googleApp({ tenantId: "contoso.com" }),
      microsoftApp({ audience: "single_tenant" }),
      microsoftApp({ pubsubTopic: "projects/acme-mail/topics/push" }),
      microsoftApp({ secretExpiresOn: "2027-02-30" }),
    ];
    for (const body of misfits) {
      const response = await send("POST", PATH, as, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await errorOf(response)).code).toBe("provider_app.invalid_fields");
    }
    expect((await send("POST", PATH, as, { ...googleApp(), clientSecret: "" })).status).toBe(400);
    await added(await send("POST", PATH, as, googleApp({ name: "Client X" })));
    const taken = await send("POST", PATH, as, microsoftApp({ name: "Client X" }));
    expect(taken.status).toBe(409);
    expect((await errorOf(taken)).code).toBe("provider_app.name_taken");
    const rows = await rowsOf(ws);
    expect(rows.apps).toHaveLength(1);
    expect(rows.secrets).toHaveLength(1);
    const other = await added(await send("POST", PATH, as, googleApp({ name: "Other" })));
    const rename = await send("PATCH", `${PATH}/${other.id}`, as, { name: "Client X" });
    expect((await errorOf(rename)).code).toBe("provider_app.name_taken");
  });

  it("AC-F017-1 a workspace holds at most PROVIDER_APPS_MAX apps", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    for (let index = 0; index < PROVIDER_APPS_MAX; index += 1)
      await added(await send("POST", PATH, as, googleApp()));
    const refused = await send("POST", PATH, as, googleApp());
    expect(refused.status).toBe(422);
    expect(await errorOf(refused)).toMatchObject({
      code: "provider_app.limit_reached",
      details: { max: PROVIDER_APPS_MAX },
    });
  });

  it("AC-F017-2 shows the redirect URI on the API's address, and Google's optional Pub/Sub topic", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const plain = await added(await send("POST", PATH, as, googleApp()));
    const redirectUri = "https://api.example.com/v1/mailboxes/oauth/callback";
    expect(plain.redirectUri).toBe(redirectUri);
    const list = await (await call(PATH, as)).json<{ redirectUri: string }>();
    expect(list.redirectUri).toBe(redirectUri);
    expect(plain["pubsubTopic"]).toBeNull();
    const topic = "projects/acme-mail/topics/gmail-push";
    const push = await added(
      await send(
        "POST",
        PATH,
        as,
        googleApp({ audience: "external", publishingStatus: "production", pubsubTopic: topic }),
      ),
    );
    expect(push).toMatchObject({ pubsubTopic: topic, publishingStatus: "production" });
    const bad = await send("PATCH", `${PATH}/${push.id}`, as, { pubsubTopic: "gmail-push" });
    expect((await errorOf(bad)).details).toMatchObject({
      issues: ["pubsubTopic: projects/<project>/topics/<topic>"],
    });
    const cleared = await send("PATCH", `${PATH}/${push.id}`, as, { pubsubTopic: null });
    expect(await cleared.json()).toMatchObject({ providerApp: { pubsubTopic: null } });
    const tenant = await added(
      await send(
        "POST",
        PATH,
        as,
        microsoftApp({ audience: "single_tenant", tenantId: "contoso.com" }),
      ),
    );
    expect(tenant).toMatchObject({ tenantId: "contoso.com", redirectUri: plain.redirectUri });
    const untenanted = await send("PATCH", `${PATH}/${tenant.id}`, as, {
      audience: "multi_tenant",
    });
    expect((await errorOf(untenanted)).details).toMatchObject({
      issues: ["tenantId: only for a single-tenant Microsoft app"],
    });
    const multi = await send("PATCH", `${PATH}/${tenant.id}`, as, {
      audience: "multi_tenant",
      tenantId: null,
    });
    expect(await multi.json()).toMatchObject({ providerApp: { tenantId: null } });
  });
});
