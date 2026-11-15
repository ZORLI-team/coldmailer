import BuildBase from "@buildbase/sdk";
import { describe, expect, it } from "vitest";
import { FakeClock, MS_PER_SECOND } from "../src/clock/index.ts";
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

  it("refuses a sign-in request for another organization", async () => {
    const { fake } = setup();
    const response = await fake.fetch(`${fake.baseUrl}/api/v1/auth/request`, {
      method: "POST",
      body: JSON.stringify({
        orgId: "ffffffffffffffffffffffff",
        clientId: fake.config.clientId,
        redirect: { success: "http://app.fake/callback", error: "http://app.fake/error" },
      }),
    });
    expect(response.status).toBe(400);
  });

  it("swaps a code for a session once, and only with the client secret", async () => {
    const { fake, owner, sdk } = setup();
    const code = fake.issueSignInCode(owner._id);

    expect((await exchange(fake, code, "wrong")).status).toBe(401);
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

  it("exchanges the org API token for a service session that expires", async () => {
    const { clock, fake, sdk } = setup();
    const swap = (token: string) =>
      fake.fetch(`${fake.baseUrl}/api/v1/auth/service-session`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      });

    expect((await swap("other:token")).status).toBe(401);
    const response = await swap(fake.config.apiToken);
    const { data } = (await response.json()) as { data: { sessionId: string; expiresAt: string } };
    expect(Date.parse(data.expiresAt)).toBe(
      clock.now() + fake.config.serviceSessionSeconds * MS_PER_SECOND,
    );

    const service = sdk.withSession(data.sessionId);
    expect(await service.workspace.list()).toHaveLength(1);
    clock.advance(fake.config.serviceSessionSeconds * MS_PER_SECOND);
    await expect(service.users.getProfile()).rejects.toMatchObject({ status: 401 });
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
