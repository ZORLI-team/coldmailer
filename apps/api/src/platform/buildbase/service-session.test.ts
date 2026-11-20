// T-014: the service credential for background work (AC-F011-3), with a fake
// BuildBase. CR-009: BuildBase has no org-token exchange, so background work
// sends the org API token itself as the Bearer, as the SDK's server client does.
import { SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { afterEach, describe, expect, it } from "vitest";
import { APP_ORIGIN } from "../../http/fixtures/http.ts";
import { setupFor, useSetupHarness } from "../setup/fixtures/setup.ts";
import { createBuildBaseHttp } from "./http.ts";
import {
  createServiceSessions,
  forgetServiceSessions,
  serviceCallRefused,
  serviceHeaders,
} from "./service-session.ts";
import { buildBaseOf, setBuildBaseClock } from "./worker.ts";

const MS_PER_SECOND = 1000;

afterEach(() => {
  forgetServiceSessions();
});

function standalone(options: { apiToken?: string } = {}) {
  const clock = new FakeClock();
  const fake = createFakeBuildBase({ clock });
  const http = createBuildBaseHttp(
    { serverUrl: fake.baseUrl, orgId: fake.config.orgId, clientId: fake.config.clientId },
    fake.fetch,
  );
  let tokenReads = 0;
  const sessions = createServiceSessions({
    apiToken: () => {
      tokenReads += 1;
      return Promise.resolve(options.apiToken ?? fake.config.apiToken);
    },
    now: () => clock.now(),
    account: `${fake.baseUrl}|${fake.config.orgId}`,
  });
  return { clock, fake, http, sessions, tokenReads: () => tokenReads };
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
  return undefined;
}

describe("the service credential", () => {
  it("AC-F011-3 background work sends the org API token as the Bearer, never a user's session, and buys no session", async () => {
    const { fake, http, sessions } = standalone();
    const user = fake.addUser({ email: "person@example.com" });
    const workspace = fake.addWorkspace({ name: "Acme", createdBy: user._id });
    fake.signIn(user._id);

    const session = await sessions.current();
    expect(session.kind).toBe("service");
    expect(serviceHeaders(session)).toEqual({ authorization: `Bearer ${fake.config.apiToken}` });
    expect(await http.workspace(session, workspace._id)).toMatchObject({ _id: workspace._id });
    const [request] = fake.requestsTo(`/api/v1/public/workspaces/${workspace._id}`);
    expect(request).toMatchObject({ orgToken: true });
    expect(request?.sessionId).toBeUndefined();
    // No exchange: the route the plan assumed answers 401 on the real server.
    expect(fake.requestsTo("/service-session")).toHaveLength(0);
  });

  it("AC-F011-3 is kept in memory, and read from the vault again after SESSION_CACHE_SECONDS", async () => {
    const { clock, sessions, tokenReads } = standalone();
    const first = await sessions.current();
    expect(await sessions.current()).toBe(first);
    expect(tokenReads()).toBe(1);

    clock.set(first.expiresAt - 1);
    expect(await sessions.current()).toBe(first);
    clock.set(first.expiresAt);
    const again = await sessions.current();
    expect(again).not.toBe(first);
    expect(again.expiresAt).toBe(first.expiresAt + SESSION_CACHE_SECONDS * MS_PER_SECOND);
    expect(tokenReads()).toBe(2);
  });

  it("AC-F011-3 callers asking at the same time share one vault read", async () => {
    const { sessions, tokenReads } = standalone();
    const all = await Promise.all([sessions.current(), sessions.current(), sessions.current()]);
    expect(new Set(all).size).toBe(1);
    expect(tokenReads()).toBe(1);
  });

  it("AC-F011-3 a refused org API token answers buildbase.api_token_refused, and the cached token is forgotten", async () => {
    const { fake, http, sessions, tokenReads } = standalone({
      apiToken: "0123456789abcdef01234567:wrong",
    });
    const owner = fake.addUser({ email: "owner@example.com" });
    const workspace = fake.addWorkspace({ name: "Acme", createdBy: owner._id });
    expect(await codeOf(http.workspace(await sessions.current(), workspace._id))).toBe(
      "buildbase.api_token_refused",
    );
    expect(await codeOf(http.members(await sessions.current(), workspace._id))).toBe(
      "buildbase.api_token_refused",
    );
    expect(tokenReads()).toBe(2);
    expect(serviceCallRefused("x", 401)).toMatchObject({
      code: "buildbase.api_token_refused",
      details: { service: "buildbase", check: "x", status: 401 },
    });
    expect(JSON.stringify(serviceCallRefused("x", 401))).not.toContain("wrong");
  });

  it("CR-009 where BuildBase does not take an org token on a route, the call fails with buildbase.api_token_refused, not a crash", async () => {
    const clock = new FakeClock();
    const strict = createFakeBuildBase({ clock, orgTokenOnPublicRoutes: false });
    const http = createBuildBaseHttp(
      { serverUrl: strict.baseUrl, orgId: strict.config.orgId, clientId: strict.config.clientId },
      strict.fetch,
    );
    const sessions = createServiceSessions({
      apiToken: () => Promise.resolve(strict.config.apiToken),
      now: () => clock.now(),
      account: "strict",
    });
    expect(await codeOf(http.members(await sessions.current(), "w"))).toBe(
      "buildbase.api_token_refused",
    );
  });
});

describe("the service credential on the Worker", () => {
  const harness = useSetupHarness();

  it("AC-F011-3 reads the org API token setup saved in the vault, and calls only BuildBase", async () => {
    await setupFor(harness).saveBuildBase(
      harness.credentials(),
      { via: "token" },
      `${APP_ORIGIN}/`,
    );
    const previous = setBuildBaseClock(() => harness.clock.now());
    try {
      const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
      harness.outbound.length = 0;
      const session = await buildBaseOf(harness.workerEnv, logger).serviceSession();
      expect(session.apiToken).toBe(harness.fake.config.apiToken);
      expect(session.sessionId).toBeDefined();
      expect(await buildBaseOf(harness.workerEnv, logger).serviceSession()).toBe(session);
      // The token is swapped once for a service session, at BuildBase and nowhere else.
      expect(harness.outbound).toHaveLength(1);
      expect(new Set(harness.outbound).size).toBe(1);
    } finally {
      setBuildBaseClock(previous);
    }
  });
});
