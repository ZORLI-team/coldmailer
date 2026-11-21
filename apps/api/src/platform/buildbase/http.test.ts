// T-014: BuildBase's HTTP routes as the facade calls them: answers parsed, failures named.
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

const SERVICE = { kind: "service", apiToken: "0123456789abcdef01234567:t", expiresAt: 0 } as const;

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

  it("answers dependency.unavailable when BuildBase cannot be reached, fails, or answers nonsense", async () => {
    const unreachable: Fetch = () => Promise.reject(new TypeError("network"));
    for (const fetchImpl of [unreachable, answering(502, {}), answering(200, "nonsense")]) {
      const http = createBuildBaseHttp(SERVER, fetchImpl);
      expect(await codeOf(http.profile("s"))).toBe("dependency.unavailable");
      expect(await codeOf(http.orgSettings())).toBe("dependency.unavailable");
      expect(await codeOf(http.members(SERVICE, "w"))).toBe("dependency.unavailable");
    }
  });

  it("AC-F011-1 a refused code or client answers auth.sign_in_failed", async () => {
    const fake = createFakeBuildBase({ baseUrl: SERVER.serverUrl });
    const server = { ...SERVER, orgId: fake.config.orgId, clientId: fake.config.clientId };
    const http = createBuildBaseHttp(server, fake.fetch);
    const user = fake.addUser({ email: "a@example.com" });
    const code = fake.issueSignInCode(user._id);
    expect(await codeOf(http.exchangeCode(code, "wrong-secret"))).toBe("auth.sign_in_failed");
    expect(await http.exchangeCode(code, fake.config.clientSecret)).toMatch(/.+/);
    expect(await codeOf(http.exchangeCode(code, fake.config.clientSecret))).toBe(
      "auth.sign_in_failed",
    );
  });
});
