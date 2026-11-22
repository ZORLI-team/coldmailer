import BuildBase from "@buildbase/sdk";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../src/clock/index.ts";
import { createFakeBuildBase } from "../src/buildbase/index.ts";
import { seedWorkspace } from "../src/seed/index.ts";

function setup() {
  const clock = new FakeClock();
  const fake = createFakeBuildBase({ clock });
  const { owner } = seedWorkspace(fake, {
    name: "Acme",
    owner: { email: "owner@example.com", name: "Olive Owner" },
  });
  const sdk = BuildBase({ serverUrl: fake.baseUrl, orgId: fake.config.orgId, fetch: fake.fetch });
  return { clock, fake, owner, sdk };
}

async function exchange(fake: ReturnType<typeof setup>["fake"], code: string, secret?: string) {
  return fake.fetch(`${fake.baseUrl}/api/v1/auth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code,
      orgId: fake.config.orgId,
      clientId: fake.config.clientId,
      clientSecret: secret ?? fake.config.clientSecret,
    }),
  });
}

describe("fake BuildBase sign-in", () => {
  it("runs the hosted sign-in: request, hosted page, code back with the state", async () => {
    const { fake, owner } = setup();
    const request = await fake.fetch(`${fake.baseUrl}/api/v1/auth/request`, {
      method: "POST",
      body: JSON.stringify({
        orgId: fake.config.orgId,
        clientId: fake.config.clientId,
        redirect: { success: "http://app.fake/callback", error: "http://app.fake/error" },
        state: "st-1",
      }),
    });
    const { data } = (await request.json()) as { data: { redirectUrl: string } };
    expect(data.redirectUrl.startsWith(`${fake.baseUrl}/sign-in?`)).toBe(true);

    const hosted = await fake.fetch(`${data.redirectUrl}&user=${owner.email}`);
    expect(hosted.status).toBe(302);
    const back = new URL(hosted.headers.get("location") ?? "");
    expect(back.origin + back.pathname).toBe("http://app.fake/callback");
    expect(back.searchParams.get("state")).toBe("st-1");
    expect(fake.state.codes.get(back.searchParams.get("code") ?? "")?.userId).toBe(owner._id);
  });

  it("answers a sign-in request for an unknown organization or client as BuildBase does", async () => {
    const { fake } = setup();
    const ask = (orgId: string, clientId: string) =>
      fake.fetch(`${fake.baseUrl}/api/v1/auth/request`, {
        method: "POST",
        body: JSON.stringify({
          orgId,
          clientId,
          redirect: { success: "http://app.fake/callback", error: "http://app.fake/error" },
        }),
      });
    // The real server: 404 for an unknown organization, 200 with success false for a wrong client.
    const unknownOrg = await ask("ffffffffffffffffffffffff", fake.config.clientId);
    expect(unknownOrg.status).toBe(404);
    expect(await unknownOrg.json()).toEqual({
      success: false,
      message: "Organization not found with id ffffffffffffffffffffffff",
    });
    const wrongClient = await ask(fake.config.orgId, "someone-else");
    expect(wrongClient.status).toBe(200);
    expect(await wrongClient.json()).toEqual({ success: false, message: "Invalid client id" });
  });

  it("swaps a code for a session once, and only with the client secret", async () => {
    const { fake, owner, sdk } = setup();
    const code = fake.issueSignInCode(owner._id);

    // As the real server answers a wrong secret (checked 2026-11-21, CR-117).
    const refused = await exchange(fake, code, "wrong");
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({
      success: false,
      message: "Invalid client secret",
    });
    const first = await exchange(fake, code);
    expect(first.status).toBe(200);
    const { data } = (await first.json()) as { data: { sessionId: string } };
    expect((await exchange(fake, code)).status).toBe(400);

    const profile = await sdk.withSession(data.sessionId).users.getProfile();
    expect(profile).toMatchObject({ _id: owner._id, email: "owner@example.com" });
  });

  it("answers 401 for a revoked or unknown session, as BuildBase does", async () => {
    const { fake, owner } = setup();
    const sessionId = fake.signIn(owner._id);
    const profile = (id: string) =>
      fake.fetch(`${fake.baseUrl}/api/v1/public/profile`, { headers: { "x-session-id": id } });

    expect((await profile(sessionId)).status).toBe(200);
    fake.revokeSession(sessionId);
    expect((await profile(sessionId)).status).toBe(401);
    expect((await profile("nope")).status).toBe(401);
    expect(fake.requestsTo("/profile").map((r) => r.sessionId)).toEqual([
      sessionId,
      sessionId,
      "nope",
    ]);
  });

  it("signs out through the SDK's logout route", async () => {
    const { fake, owner } = setup();
    const sessionId = fake.signIn(owner._id);
    const logout = await fake.fetch(`${fake.baseUrl}/api/v1/public/logout`, {
      method: "POST",
      headers: { "x-session-id": sessionId },
    });
    expect(logout.status).toBe(200);
    expect(fake.state.sessions.get(sessionId)?.revoked).toBe(true);
  });

  it("CR-009 refuses the service-session exchange even with the org API token, as BuildBase does", async () => {
    const { fake } = setup();
    const swap = (token: string) =>
      fake.fetch(`${fake.baseUrl}/api/v1/auth/service-session`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      });
    expect((await swap("other:token")).status).toBe(401);
    expect((await swap(fake.config.apiToken)).status).toBe(401);
    expect(fake.state.sessions.size).toBe(0);
  });

  it("CR-009 takes the org API token as the Bearer on server routes: 404 SUBSCRIBER_NOT_FOUND, 401 for a bad token", async () => {
    const { fake } = setup();
    const path = `${fake.baseUrl}/api/v1/server/subscribers/nobody%40example.invalid`;
    const subscriber = (token: string) =>
      fake.fetch(path, { headers: { authorization: `Bearer ${token}` } });
    const unknown = await subscriber(fake.config.apiToken);
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ success: false, code: "SUBSCRIBER_NOT_FOUND" });
    expect((await subscriber(`${fake.config.orgId}:wrong`)).status).toBe(401);
    expect((await fake.fetch(path)).status).toBe(401);
  });

  it("CR-116 refuses the org API token as the Bearer on workspace routes, as the real server does, and takes the session the token exchange gives", async () => {
    const { fake } = setup();
    const list = (headers: Record<string, string>) =>
      fake.fetch(`${fake.baseUrl}/api/v1/public/workspaces`, { headers });
    expect((await list({ authorization: `Bearer ${fake.config.apiToken}` })).status).toBe(401);

    const exchange = (token: string) =>
      fake.fetch(`${fake.baseUrl}/api/v1/public/token/exchange`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, expiresIn: 60 }),
      });
    expect((await exchange(`${fake.config.orgId}:wrong`)).status).toBe(401);
    const answer = await exchange(fake.config.apiToken);
    const body = (await answer.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ expiresIn: 60, orgId: fake.config.orgId });
    expect(typeof body["sessionId"]).toBe("string");
    const listed = await list({ "x-session-id": String(body["sessionId"]) });
    expect(listed.status).toBe(200);
    expect(await listed.json()).toHaveLength(1);
  });
});

describe("fake BuildBase session load", () => {
  it("AC-F001-1 T-077 answers what the React SDK reads as a session loads, for a live session only", async () => {
    const { fake, owner } = setup();
    const sessionId = fake.signIn(owner._id);
    const read = (path: string, session?: string) =>
      fake.fetch(`${fake.baseUrl}/api/v1/public/${path}`, {
        headers: session === undefined ? {} : { "x-session-id": session },
      });
    expect(await (await read("device-token", sessionId)).json()).toEqual({
      success: true,
      data: { deviceToken: "" },
    });
    for (const path of ["users/attributes", "users/features"]) {
      expect(await (await read(path, sessionId)).json()).toEqual({ success: true, data: {} });
      expect((await read(path)).status).toBe(401);
    }
  });
});
