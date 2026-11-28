// T-014, CR-116: BuildBase's routes as the facade calls them through the SDK:
// answers parsed, failures named.
import { AppError } from "@ce/core/errors";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { describe, expect, it } from "vitest";
import type { Fetch } from "../../observability/index.ts";
import { createBuildBaseHttp } from "./http.ts";

const SERVER = {
  serverUrl: "https://buildbase.test",
  orgId: "0123456789abcdef01234567",
  clientId: "c",
};

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
  return undefined;
}

const SERVICE = {
  kind: "service",
  apiToken: "0123456789abcdef01234567:t",
  sessionId: "service-session",
  expiresAt: 0,
} as const;

const answering =
  (status: number, body: unknown): Fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe("BuildBase's HTTP routes", () => {
  it("AC-F011-2 reads answers with or without BuildBase's data envelope", async () => {
    const profile = { _id: "u1", email: "a@example.com" };
    for (const body of [profile, { success: true, data: profile }])
      expect(await createBuildBaseHttp(SERVER, answering(200, body)).profile("s")).toEqual(profile);
    // Live BuildBase answers seen on staging: a null name, an `id` instead of `_id`, a nested user.
    const lenient = [
      { _id: "u1", email: "a@example.com", name: null, role: "user" },
      { id: "u1", email: "a@example.com" },
      { success: true, data: { user: { _id: "u1", email: "a@example.com" } } },
      { user: { _id: "u1", email: "a@example.com", name: "" } },
    ];
    for (const body of lenient)
      expect(await createBuildBaseHttp(SERVER, answering(200, body)).profile("s")).toEqual(profile);
    expect(
      await createBuildBaseHttp(
        SERVER,
        answering(200, { _id: "u1", email: "a@example.com", name: "Ann" }),
      ).profile("s"),
    ).toEqual({ ...profile, name: "Ann" });
  });

  it("AC-F011-2 a 401 on a session route signs the person out", async () => {
    const http = createBuildBaseHttp(SERVER, answering(401, { success: false }));
    expect(await codeOf(http.profile("s"))).toBe("auth.signed_out");
    expect(await codeOf(http.workspace("s", "w"))).toBe("auth.signed_out");
    // With the org API token it is the token BuildBase refused, never a signed-out person.
    expect(await codeOf(http.workspace(SERVICE, "w"))).toBe("buildbase.api_token_refused");
    // Signing out a session BuildBase already ended is fine.
    await expect(http.signOut("s")).resolves.toBeUndefined();
  });

  it("CR-130 reads each member's name when BuildBase gives the user itself, and none for a bare id", async () => {
    const body = {
      success: true,
      data: [
        { user: { _id: "u1", name: "Priya Raman", email: "priya@example.com" }, role: "admin" },
        { user: { _id: "u2", name: "" }, role: "user" },
        { user: "u3", role: "user" },
      ],
    };
    expect(await createBuildBaseHttp(SERVER, answering(200, body)).members(SERVICE, "w")).toEqual([
      { user: "u1", role: "admin", name: "Priya Raman" },
      { user: "u2", role: "user", name: null },
      { user: "u3", role: "user", name: null },
    ]);
  });

  it("answers dependency.unavailable when BuildBase cannot be reached, fails, or answers nonsense", async () => {
    const unreachable: Fetch = () => Promise.reject(new TypeError("network"));
    for (const fetchImpl of [unreachable, answering(502, {}), answering(200, "nonsense")]) {
      const http = createBuildBaseHttp(SERVER, fetchImpl);
      expect(await codeOf(http.profile("s"))).toBe("dependency.unavailable");
      expect(await codeOf(http.orgSettings())).toBe("dependency.unavailable");
      expect(await codeOf(http.members(SERVICE, "w"))).toBe("dependency.unavailable");
      expect(await codeOf(http.permissions("s", "w"))).toBe("dependency.unavailable");
    }
  });

  it("CR-116 calls BuildBase through the given fetch, on the session as x-session-id, never the org token as a Bearer", async () => {
    const seen: { url: string; session: string | null; authorization: string | null }[] = [];
    const recording: Fetch = (input, init) => {
      const request = new Request(input, init);
      seen.push({
        url: request.url,
        session: request.headers.get("x-session-id"),
        authorization: request.headers.get("authorization"),
      });
      return Promise.resolve(Response.json({ _id: "u1", email: "a@example.com" }));
    };
    const http = createBuildBaseHttp(SERVER, recording);
    await http.profile("person-session");
    await http.workspace(SERVICE, "w1").catch(() => undefined);
    await http.permissions("person-session", "w1").catch(() => undefined);
    expect(seen).toEqual([
      {
        url: "https://buildbase.test/api/v1/public/profile",
        session: "person-session",
        authorization: null,
      },
      {
        url: "https://buildbase.test/api/v1/public/workspaces/w1",
        session: "service-session",
        authorization: null,
      },
      {
        url: "https://buildbase.test/api/v1/public/workspaces/w1/permissions/me",
        session: "person-session",
        authorization: null,
      },
    ]);
  });

  it("AC-F011-2 what a person may do is BuildBase's own answer; a workspace not theirs is null", async () => {
    const fake = createFakeBuildBase({ baseUrl: SERVER.serverUrl });
    const server = { ...SERVER, orgId: fake.config.orgId, clientId: fake.config.clientId };
    const http = createBuildBaseHttp(server, fake.fetch);
    const owner = fake.addUser({ email: "owner@example.com" });
    const stranger = fake.addUser({ email: "stranger@example.com" });
    const workspace = fake.addWorkspace({
      name: "Acme",
      createdBy: owner._id,
      permissions: { admin: ["events.read"] },
    });
    fake.addMember(workspace._id, owner._id, "admin");
    expect(await http.permissions(fake.signIn(owner._id), workspace._id)).toMatchObject({
      role: "admin",
      isOwner: true,
    });
    expect(await http.permissions(fake.signIn(stranger._id), workspace._id)).toBeNull();
    const ended = fake.signIn(owner._id);
    fake.revokeSession(ended);
    expect(await codeOf(http.permissions(ended, workspace._id))).toBe("auth.signed_out");
  });

  it("AC-F011-1 a refused code answers auth.sign_in_failed", async () => {
    const fake = createFakeBuildBase({ baseUrl: SERVER.serverUrl });
    const server = { ...SERVER, orgId: fake.config.orgId, clientId: fake.config.clientId };
    const http = createBuildBaseHttp(server, fake.fetch);
    const user = fake.addUser({ email: "a@example.com" });
    const code = fake.issueSignInCode(user._id);
    expect(await http.exchangeCode(code, fake.config.clientSecret)).toMatch(/.+/);
    expect(await codeOf(http.exchangeCode(code, fake.config.clientSecret))).toBe(
      "auth.sign_in_failed",
    );
  });

  it("AC-F011-1 CR-117 a stale client secret or id is the instance's problem, not a failed sign-in", async () => {
    const fake = createFakeBuildBase({ baseUrl: SERVER.serverUrl });
    const server = { ...SERVER, orgId: fake.config.orgId, clientId: fake.config.clientId };
    const http = createBuildBaseHttp(server, fake.fetch);
    const user = fake.addUser({ email: "a@example.com" });
    const code = fake.issueSignInCode(user._id);
    expect(await codeOf(http.exchangeCode(code, "rotated-away"))).toBe(
      "buildbase.client_secret_refused",
    );
    const otherClient = createBuildBaseHttp({ ...server, clientId: "deleted-client" }, fake.fetch);
    expect(await codeOf(otherClient.exchangeCode(code, fake.config.clientSecret))).toBe(
      "buildbase.client_secret_refused",
    );
    // As the real server words it (checked 2026-11-21): 400, even for a code no sign-in issued.
    const real = createBuildBaseHttp(server, () =>
      Promise.resolve(
        Response.json({ success: false, message: "Invalid client secret" }, { status: 400 }),
      ),
    );
    expect(await codeOf(real.exchangeCode("any-code", "stale"))).toBe(
      "buildbase.client_secret_refused",
    );
    // The code itself refused stays a failed sign-in; the code was not spent above.
    expect(await http.exchangeCode(code, fake.config.clientSecret)).toMatch(/.+/);
  });
});
