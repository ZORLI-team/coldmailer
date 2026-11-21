// T-022: the coordinator refreshes access tokens TOKEN_REFRESH_SKEW_SECONDS
// before expiry or after a 401, keeps the tokens in the vault, and stops for
// good on invalid_grant: Reconnect needed, sends paused (AC-F021-1), until
// the owner reconnects. Fake clock and a scripted refresher; no provider host.
import { TOKEN_REFRESH_SKEW_SECONDS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  clock,
  connect,
  eventsOf,
  FAKE_CLIENT_SECRET,
  fireAlarm,
  MS_PER_HOUR,
  MS_PER_SECOND,
  provisionedWorkspace,
  providerApp,
  refreshed,
  refresher,
  secretsOf,
  useCoordinator,
  vault,
} from "./fixtures/coordinator.ts";
import { mailboxTokenNames } from "./tokens.ts";

useCoordinator();

const SKEW_MS = TOKEN_REFRESH_SKEW_SECONDS * MS_PER_SECOND;

async function tokenOf(workspaceId: Parameters<typeof secretsOf>[0], name: string) {
  return (await vault().forWorkspace(workspaceId).get(name)).reveal();
}

describe("token refresh", () => {
  it("AC-F021-1 refreshes TOKEN_REFRESH_SKEW_SECONDS before expiry with the issuing app, and replaces the access token", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const mailbox = await connect(workspaceId, app);
    const tracked = await mailbox.stub.status();
    expect(tracked).toMatchObject({ health: "healthy", sendsPaused: false, failures: 0 });
    expect(tracked?.nextRefreshAt).toBe(clock.now() + MS_PER_HOUR - SKEW_MS);

    clock.advance(MS_PER_HOUR - SKEW_MS);
    refresher.answers.push(refreshed("fake-access-token-1"));
    expect(await fireAlarm(mailbox)).toBe(true);

    expect(refresher.requests).toEqual([
      {
        provider: "google",
        clientId: app.clientId,
        clientSecret: FAKE_CLIENT_SECRET,
        tenantId: null,
        refreshToken: "fake-refresh-token-0",
        scopes: ["https://mail.google.example/scope"],
      },
    ]);
    const names = mailboxTokenNames(mailbox.mailboxId);
    expect(await tokenOf(workspaceId, names.accessToken)).toBe("fake-access-token-1");
    expect(await tokenOf(workspaceId, names.refreshToken)).toBe("fake-refresh-token-0");
    const status = await mailbox.stub.status();
    expect(status).toMatchObject({ health: "healthy", expiresAt: clock.now() + MS_PER_HOUR });
    expect(status?.nextRefreshAt).toBe(clock.now() + MS_PER_HOUR - SKEW_MS);
    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      [
        "credential.refreshed",
        {
          mailboxId: mailbox.mailboxId,
          providerAppId: app.id,
          expiresAt: clock.now() + MS_PER_HOUR,
          refreshTokenRotated: false,
        },
      ],
    ]);
    expect(events[0]).toMatchObject({ workspaceId, actor: "mailbox_coordinator" });
  });

  it("AC-F021-1 stores a rotated refresh token in place of the old one, never beside it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    refresher.answers.push(refreshed("fake-access-token-1", "fake-refresh-token-1"));
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);
    const names = mailboxTokenNames(mailbox.mailboxId);
    expect(await tokenOf(workspaceId, names.refreshToken)).toBe("fake-refresh-token-1");
    const { entries } = await secretsOf(workspaceId);
    expect(
      entries
        .filter((entry) => entry.name.startsWith("mailbox."))
        .map((entry) => entry.name)
        .sort(),
    ).toEqual([names.accessToken, names.refreshToken].sort());
    const [event] = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(event?.payload).toMatchObject({ refreshTokenRotated: true });
  });

  it("AC-F021-1 reads an instance app's secret and a Microsoft tenant from the instance", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(null, "microsoft");
    const mailbox = await connect(workspaceId, app);
    refresher.answers.push(refreshed("fake-access-token-1"));
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);
    expect(refresher.requests[0]).toMatchObject({
      provider: "microsoft",
      clientSecret: FAKE_CLIENT_SECRET,
      tenantId: "contoso.example",
    });
    expect(await mailbox.stub.status()).toMatchObject({ health: "healthy", failures: 0 });
  });

  it("AC-F021-1 answers the saved access token until the skew, refreshes first inside it, and at once after a 401", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    expect(await mailbox.stub.accessToken()).toMatchObject({
      ok: true,
      accessToken: "fake-access-token-0",
    });
    expect(refresher.requests).toHaveLength(0);

    clock.advance(MS_PER_HOUR - SKEW_MS);
    refresher.answers.push(refreshed("fake-access-token-1"));
    expect(await mailbox.stub.accessToken()).toEqual({
      ok: true,
      accessToken: "fake-access-token-1",
      expiresAt: clock.now() + MS_PER_HOUR,
    });

    refresher.answers.push(refreshed("fake-access-token-2"));
    expect(await mailbox.stub.accessToken({ rejected: true })).toMatchObject({
      ok: true,
      accessToken: "fake-access-token-2",
    });
    expect(refresher.requests).toHaveLength(2);
  });

  it("AC-F021-1 callers that need a refresh at the same time share one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    let release: (value: undefined) => void = () => undefined;
    refresher.gate = new Promise<undefined>((resolve) => {
      release = resolve;
    });
    refresher.answers.push(refreshed("fake-access-token-1"), refreshed("fake-access-token-2"));
    clock.advance(MS_PER_HOUR);
    const answers = Promise.all([
      mailbox.stub.accessToken(),
      mailbox.stub.accessToken({ rejected: true }),
    ]);
    while (refresher.requests.length === 0) await new Promise((resolve) => setTimeout(resolve, 1));
    await new Promise((resolve) => setTimeout(resolve, 1));
    release(undefined);
    const [first, second] = await answers;
    expect(first).toMatchObject({ ok: true, accessToken: "fake-access-token-1" });
    expect(second).toMatchObject({ ok: true, accessToken: "fake-access-token-1" });
    expect(refresher.requests).toHaveLength(1);
  });

  it("AC-F021-1 invalid_grant sets Reconnect needed, pauses sends and stops refreshing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const mailbox = await connect(workspaceId, app);
    refresher.answers.push({ kind: "invalid_grant" });
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);

    expect(await mailbox.stub.status()).toMatchObject({
      health: "reconnect_needed",
      sendsPaused: true,
      nextRefreshAt: null,
    });
    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      [
        "credential.revoked",
        { mailboxId: mailbox.mailboxId, providerAppId: app.id, reason: "invalid_grant" },
      ],
      ["mailbox.paused", { mailboxId: mailbox.mailboxId, reason: "reconnect_needed" }],
      [
        "mailbox.health_changed",
        { mailboxId: mailbox.mailboxId, health: "reconnect_needed", previousHealth: "healthy" },
      ],
    ]);
    expect(await mailbox.stub.accessToken({ rejected: true })).toEqual({
      ok: false,
      reason: "reconnect_needed",
    });
    expect(await fireAlarm(mailbox)).toBe(false);
    expect(refresher.requests).toHaveLength(1);
  });

  it("AC-F021-1 a refresh token missing from the vault is Reconnect needed too, without asking the provider", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId), {
      refreshToken: null,
    });
    clock.advance(MS_PER_HOUR);
    expect(await mailbox.stub.accessToken()).toEqual({ ok: false, reason: "reconnect_needed" });
    expect(refresher.requests).toHaveLength(0);
    const [revoked] = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(revoked?.payload).toMatchObject({ reason: "refresh_token_missing" });
  });

  it("AC-F021-1 reconnecting replaces the tokens, resumes sends and refreshes again", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const mailbox = await connect(workspaceId, app);
    refresher.answers.push({ kind: "invalid_grant" });
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);

    const correlationId = newId("cor");
    const status = await mailbox.stub.track({
      mailboxId: mailbox.mailboxId,
      workspaceId,
      provider: "google",
      providerAppId: mailbox.providerAppId,
      providerAppScope: "workspace",
      scopes: ["https://mail.google.example/scope"],
      expiresAt: clock.now() + MS_PER_HOUR,
      correlationId,
    });
    expect(status).toMatchObject({ health: "healthy", sendsPaused: false, failures: 0 });
    expect(status.nextRefreshAt).toBe(clock.now() + MS_PER_HOUR - SKEW_MS);
    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(events.slice(-2).map((event) => [event.type, event.payload])).toEqual([
      ["mailbox.resumed", { mailboxId: mailbox.mailboxId, reason: "reconnected" }],
      [
        "mailbox.health_changed",
        { mailboxId: mailbox.mailboxId, health: "healthy", previousHealth: "reconnect_needed" },
      ],
    ]);
    expect(events.at(-1)?.correlationId).toBe(correlationId);
  });
});
