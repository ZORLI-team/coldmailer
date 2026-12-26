// T-023: connecting through a provider app's OAuth flow uses a one-time
// state (OAUTH_STATE_TTL_SECONDS) with PKCE and records the issuing provider
// app on the mailbox (AC-F018-1). On local D1, KV and the coordinator, with a
// scripted connector standing in for Google.
import { OAUTH_STATE_TTL_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { codeChallengeOf } from "./oauth/state.ts";
import { mailboxCounter } from "./usage.ts";
import {
  API_ORIGIN_CALLBACK,
  callback,
  clock,
  connectOAuth,
  db,
  FAKE_CLIENT_SECRET,
  instanceLinks,
  landing,
  member,
  provider,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  start,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";
import { exchanged } from "./fixtures/scripted.ts";

useMailboxesApi();

describe("connecting through OAuth", () => {
  it("AC-F018-1 starts with a one-time state and a PKCE S256 challenge, kept for OAUTH_STATE_TTL_SECONDS", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const { response, state } = await start(member(workspaceId), app.id);
    expect(response.status).toBe(200);
    const [asked] = provider.authorizations;
    expect(asked).toMatchObject({
      clientId: app.clientId,
      redirectUri: API_ORIGIN_CALLBACK,
      state,
    });
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(asked?.codeChallenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const keys = (await env.CACHE.list({ prefix: "oauth_state:" })).keys.map((key) => key.name);
    expect(keys.some((key) => key.includes(state ?? "none"))).toBe(false);

    const code = "fake-code-1";
    const query = landing(await callback({ state: state ?? "", code }));
    expect(query.get("connected")).toMatch(/^mbx_/);
    const [exchange] = provider.exchanges;
    expect(exchange).toMatchObject({ code, clientSecret: FAKE_CLIENT_SECRET });
    expect(await codeChallengeOf(exchange?.codeVerifier ?? "")).toBe(asked?.codeChallenge);
  });

  it("AC-F018-1 records the issuing provider app; tokens go to the vault and the coordinator tracks them", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const as = member(workspaceId);
    const id = await connectOAuth(as, app.id, "shared");
    const rows = await rowsOf(workspaceId);
    expect(rows.mailboxes).toMatchObject([
      {
        id,
        address: provider.address,
        displayName: "Sam Rivera",
        provider: "google",
        providerAppId: app.id,
        providerAppScope: "workspace",
        connectedBy: as.userId,
        removedAt: null,
      },
    ]);
    expect(rows.credentials).toMatchObject([
      { mailboxId: id, kind: "oauth", providerAppId: app.id },
    ]);
    expect(rows.credentials[0]?.scopes).toHaveLength(2);
    expect(rows.owners.filter((row) => row.resourceType === "mailbox")).toMatchObject([
      { resourceId: id, ownerId: as.userId, scope: "shared", state: "active" },
    ]);
    const names = rows.secrets.map((secret) => secret.name).sort();
    expect(names).toEqual([
      `mailbox.${id.toLowerCase()}.access_token`,
      `mailbox.${id.toLowerCase()}.refresh_token`,
    ]);
    const events = rows.events.filter((event) => event.subject === `mailbox:${id}`);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      [
        "mailbox.connected",
        { mailboxId: id, provider: "google", providerAppId: app.id, visibility: "shared" },
      ],
      [
        "credential.connected",
        { mailboxId: id, providerAppId: app.id, kind: "oauth", reconnect: false },
      ],
    ]);
    const status = await coordinatorFor(env.MAILBOX_COORDINATOR, id).status();
    expect(status).toMatchObject({
      mailboxId: id,
      workspaceId,
      providerAppId: app.id,
      health: "healthy",
    });
    expect(status?.expiresAt).toBe(clock.now() + 3600 * MS_PER_SECOND);
  });

  it("AC-F018-1 a state works once and only within OAUTH_STATE_TTL_SECONDS", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const as = member(workspaceId);
    const first = await start(as, app.id);
    landing(await callback({ state: first.state ?? "", code: "fake-code" }));
    const again = await callback({ state: first.state ?? "", code: "fake-code" });
    expect(again.status).toBe(400);
    expect((await errorOf(again)).code).toBe("mailbox.oauth_state_invalid");

    const late = await start(as, app.id);
    clock.advance(OAUTH_STATE_TTL_SECONDS * MS_PER_SECOND);
    const expired = await callback({ state: late.state ?? "", code: "fake-code" });
    expect((await errorOf(expired)).code).toBe("mailbox.oauth_state_invalid");
    const forged = await callback({ state: "x".repeat(43), code: "fake-code" });
    expect(forged.status).toBe(400);
    expect(provider.exchanges).toHaveLength(1);
  });

  it("CR-221 a sign-in with a permission left unticked connects nothing and gives its tokens back", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const begun = await start(member(workspaceId), app.id);
    provider.answers.push(
      exchanged(provider.address, { scopes: ["https://mail.example.test/read"] }),
    );
    const query = landing(await callback({ state: begun.state ?? "", code: "fake-code" }));
    expect(query.get("problem")).toBe("mailbox.oauth_denied");
    expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
    expect(provider.revokes).toHaveLength(1);
  });

  it("AC-F018-1 a declined sign-in or a refused code connects nothing and says why", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const as = member(workspaceId);
    const declined = await start(as, app.id);
    const query = landing(await callback({ state: declined.state ?? "", error: "access_denied" }));
    expect(query.get("problem")).toBe("mailbox.oauth_denied");

    const refused = await start(as, app.id);
    provider.answers.push({ kind: "invalid_grant" });
    const second = landing(await callback({ state: refused.state ?? "", code: "fake-code" }));
    expect(second.get("problem")).toBe("mailbox.oauth_denied");

    const busy = await start(as, app.id);
    provider.answers.push({ kind: "transient", reason: "server_error" });
    const third = landing(await callback({ state: busy.state ?? "", code: "fake-code" }));
    expect(third.get("problem")).toBe("mailbox.provider_failed");
    const rows = await rowsOf(workspaceId);
    expect(rows.mailboxes).toEqual([]);
    expect(rows.secrets).toEqual([]);
  });

  it("AC-F018-1 AC-F017-4 an instance app's mailbox is counted for the workspace and for the instance", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(null);
    const id = await connectOAuth(member(workspaceId), app.id);
    const [mailbox] = (await rowsOf(workspaceId)).mailboxes;
    expect(mailbox).toMatchObject({
      provider: "google",
      providerAppId: app.id,
      providerAppScope: "instance",
    });
    expect((await instanceLinks()).filter((link) => link.providerAppId === app.id)).toMatchObject([
      { mailboxId: id, mailboxWorkspaceId: workspaceId },
    ]);
    expect(await mailboxCounter.count(db(), app.id, workspaceId)).toBe(1);
    expect(await mailboxCounter.count(db(), app.id, null)).toBe(1);
  });

  it("AC-F018-1 refuses an unknown app, and an app the provider refused (Broken)", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const missing = await start(as, "app_01JD0000000000000000000009");
    expect(missing.response.status).toBe(404);

    const app = await providerApp(workspaceId);
    provider.answers.push({ kind: "invalid_client" });
    const broken = await start(as, app.id);
    const query = landing(await callback({ state: broken.state ?? "", code: "fake-code" }));
    expect(query.get("problem")).toBe("mailbox.provider_app_unusable");
    const again = await start(as, app.id);
    expect(again.response.status).toBe(422);
    expect((await errorOf(again.response)).code).toBe("mailbox.provider_app_unusable");
  });
});
