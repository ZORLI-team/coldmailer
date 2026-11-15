// T-014: the service session for background work (AC-F011-3), with a fake BuildBase.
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
import { createServiceSessions, forgetServiceSessions } from "./service-session.ts";
import { buildBaseOf, setBuildBaseClock } from "./worker.ts";

const MS_PER_SECOND = 1000;

afterEach(() => {
  forgetServiceSessions();
});

function standalone(options: { apiToken?: string } = {}) {
  const clock = new FakeClock();
  const fake = createFakeBuildBase({ clock, serviceSessionSeconds: SESSION_CACHE_SECONDS * 3 });
  const http = createBuildBaseHttp(
    { serverUrl: fake.baseUrl, orgId: fake.config.orgId, clientId: fake.config.clientId },
    fake.fetch,
  );
  let tokenReads = 0;
  const sessions = createServiceSessions({
    http,
    apiToken: () => {
      tokenReads += 1;
      return Promise.resolve(options.apiToken ?? fake.config.apiToken);
    },
    now: () => clock.now(),
    account: `${fake.baseUrl}|${fake.config.orgId}`,
  });
  return {
    clock,
    fake,
    sessions,
    exchanges: () => fake.requestsTo("/service-session").length,
    tokenReads: () => tokenReads,
  };
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
  return undefined;
}

describe("the service session", () => {
  it("AC-F011-3 background work uses a service session from the org-token exchange, never a user's session", async () => {
    const { fake, sessions } = standalone();
    const user = fake.addUser({ email: "person@example.com" });
    fake.signIn(user._id);

    const session = await sessions.current();
    expect(session.kind).toBe("service");
    const granted = fake.state.sessions.get(session.sessionId);
    expect(granted?.kind).toBe("service");
    expect(granted?.userId).toBeUndefined();
    // The exchange carried the org API token, not a person's session.
    expect(fake.requestsTo("/service-session").map((r) => r.sessionId)).toEqual([undefined]);
    // BuildBase accepts it on the routes background work calls.
    const workspaces = await fake.fetch(`${fake.baseUrl}/api/v1/public/workspaces`, {
      headers: { "x-session-id": session.sessionId },
    });
    expect(workspaces.status).toBe(200);
  });

  it("AC-F011-3 is cached, and renewed once less than SESSION_CACHE_SECONDS of it is left", async () => {
    const { clock, sessions, exchanges, tokenReads } = standalone();
    const first = await sessions.current();
    expect((await sessions.current()).sessionId).toBe(first.sessionId);
    expect(exchanges()).toBe(1);
    expect(tokenReads()).toBe(1);

    clock.set(first.expiresAt - SESSION_CACHE_SECONDS * MS_PER_SECOND + 1);
    const renewed = await sessions.current();
    expect(renewed.sessionId).not.toBe(first.sessionId);
    expect(renewed.expiresAt).toBeGreaterThan(first.expiresAt);
    expect(exchanges()).toBe(2);
  });

  it("AC-F011-3 callers asking at the same time share one exchange", async () => {
    const { sessions, exchanges } = standalone();
    const all = await Promise.all([sessions.current(), sessions.current(), sessions.current()]);
    expect(new Set(all.map((s) => s.sessionId)).size).toBe(1);
    expect(exchanges()).toBe(1);
  });

  it("AC-F011-3 a refused org API token answers buildbase.api_token_refused, and nothing is cached", async () => {
    const { sessions, exchanges } = standalone({ apiToken: "0123456789abcdef01234567:wrong" });
    expect(await codeOf(sessions.current())).toBe("buildbase.api_token_refused");
    expect(await codeOf(sessions.current())).toBe("buildbase.api_token_refused");
    expect(exchanges()).toBe(2);
  });
});

describe("the service session on the Worker", () => {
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
      const facade = buildBaseOf(harness.workerEnv, logger);
      harness.outbound.length = 0;
      const session = await facade.serviceSession();
      expect(harness.fake.state.sessions.get(session.sessionId)?.kind).toBe("service");
      expect((await buildBaseOf(harness.workerEnv, logger).serviceSession()).sessionId).toBe(
        session.sessionId,
      );
      expect(new Set(harness.outbound)).toEqual(new Set([new URL(harness.fake.baseUrl).origin]));
    } finally {
      setBuildBaseClock(previous);
    }
  });
});
