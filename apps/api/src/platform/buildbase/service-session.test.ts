// T-014, CR-116: the service credential for background work (AC-F011-3), with
// a fake BuildBase. The org API token is swapped at BuildBase's token
// exchange route, and every call runs on the session it gives. The token
// itself is never the Bearer, since the real server refuses it.
import { BUILDBASE_SERVICE_SESSION_SECONDS, SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { MS_PER_SECOND } from "@ce/core/time";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { afterEach, describe, expect, it } from "vitest";
import { APP_ORIGIN } from "../../http/fixtures/http.ts";
import { setupFor, useSetupHarness } from "../setup/fixtures/setup.ts";
import { createBuildBaseHttp } from "./http.ts";
import { exchangeServiceToken } from "./service-exchange.ts";
import {
  createServiceSessions,
  forgetServiceSessions,
  serviceCallRefused,
} from "./service-session.ts";
import { buildBaseOf, setBuildBaseClock } from "./worker.ts";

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
    exchange: (token) => exchangeServiceToken(fake.baseUrl, token, fake.fetch),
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
  it("AC-F011-3 background work runs on the session exchanged for the org API token, never a user's session or the bare token", async () => {
    const { fake, http, sessions } = standalone();
    const user = fake.addUser({ email: "person@example.com" });
    const workspace = fake.addWorkspace({ name: "Acme", createdBy: user._id });
    const personal = fake.signIn(user._id);

    const session = await sessions.current();
    expect(session.kind).toBe("service");
    expect(session.sessionId).not.toBe(personal);
    expect(fake.state.sessions.get(session.sessionId)?.kind).toBe("service");
    expect(await http.workspace(session, workspace._id)).toMatchObject({ _id: workspace._id });
    const [request] = fake.requestsTo(`/api/v1/public/workspaces/${workspace._id}`);
    expect(request?.orgToken).toBeUndefined();
    expect(request?.sessionId).toBe(session.sessionId);
    expect(fake.requestsTo("/token/exchange")).toHaveLength(1);
    // The plan's assumed route answers 401 on the real server, so it is never asked.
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

  it("AC-F011-3 reading the token again keeps its session until half of BUILDBASE_SERVICE_SESSION_SECONDS has passed", async () => {
    const { clock, fake, sessions, tokenReads } = standalone();
    const exchangedAt = clock.now();
    const first = await sessions.current();
    const minutes = 10;
    for (let minute = 1; minute <= minutes; minute += 1) {
      clock.set(exchangedAt + minute * SESSION_CACHE_SECONDS * MS_PER_SECOND);
      expect((await sessions.current()).sessionId).toBe(first.sessionId);
    }
    expect(tokenReads()).toBe(minutes + 1);
    expect(fake.requestsTo("/token/exchange")).toHaveLength(1);

    clock.set(exchangedAt + (BUILDBASE_SERVICE_SESSION_SECONDS * MS_PER_SECOND) / 2);
    const renewed = await sessions.current();
    expect(renewed.sessionId).not.toBe(first.sessionId);
    expect(await sessions.current()).toBe(renewed);
    expect(fake.requestsTo("/token/exchange")).toHaveLength(2);
  });

  it("AC-F011-3 callers asking at the same time share one vault read", async () => {
    const { sessions, tokenReads } = standalone();
    const all = await Promise.all([sessions.current(), sessions.current(), sessions.current()]);
    expect(new Set(all).size).toBe(1);
    expect(tokenReads()).toBe(1);
  });

  it("AC-F011-3 a refused org API token answers buildbase.api_token_refused, and the cached token is forgotten", async () => {
    const { sessions, tokenReads } = standalone({ apiToken: "0123456789abcdef01234567:wrong" });
    expect(await codeOf(sessions.current())).toBe("buildbase.api_token_refused");
    expect(await codeOf(sessions.current())).toBe("buildbase.api_token_refused");
    expect(tokenReads()).toBe(2);
    expect(serviceCallRefused("x", 401)).toMatchObject({
      code: "buildbase.api_token_refused",
      details: { service: "buildbase", check: "x", status: 401 },
    });
    expect(JSON.stringify(serviceCallRefused("x", 401))).not.toContain("wrong");
  });

  it("AC-F011-3 a service session BuildBase ended answers buildbase.api_token_refused, and the next call exchanges again", async () => {
    const { fake, http, sessions } = standalone();
    const owner = fake.addUser({ email: "owner@example.com" });
    const workspace = fake.addWorkspace({ name: "Acme", createdBy: owner._id });
    const first = await sessions.current();
    fake.revokeSession(first.sessionId);
    expect(await codeOf(http.members(first, workspace._id))).toBe("buildbase.api_token_refused");
    const again = await sessions.current();
    expect(again.sessionId).not.toBe(first.sessionId);
    expect(await http.members(again, workspace._id)).toEqual([]);
  });

  it("CR-116 without the token exchange the call fails with dependency.unavailable, and the token is never sent as a Bearer", async () => {
    const clock = new FakeClock();
    const fake = createFakeBuildBase({ clock });
    const sent: (string | null)[] = [];
    const noExchange = (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      sent.push(request.headers.get("authorization"));
      return request.url.endsWith("/token/exchange")
        ? Promise.resolve(new Response("Not found", { status: 404 }))
        : fake.fetch(request);
    };
    const sessions = createServiceSessions({
      apiToken: () => Promise.resolve(fake.config.apiToken),
      now: () => clock.now(),
      account: "no-exchange",
      exchange: (token) => exchangeServiceToken(fake.baseUrl, token, noExchange),
    });
    expect(await codeOf(sessions.current())).toBe("dependency.unavailable");
    expect(sent).toEqual([null]);
    expect(fake.requestsTo("/api/v1/public/workspaces")).toHaveLength(0);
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

  it("CR-223 a session kept for a while that is refused has ended, so the call may be made again; a fresh one's refusal is final", async () => {
    const { clock, sessions } = standalone();
    await sessions.current();
    expect(serviceCallRefused("workspace", 401)).toMatchObject({
      code: "buildbase.api_token_refused",
      kind: "permanent",
    });
    const first = await sessions.current();
    clock.set(first.expiresAt);
    await sessions.current();
    expect(serviceCallRefused("workspace", 401)).toMatchObject({
      code: "buildbase.session_ended",
      kind: "retryable",
    });
  });
});
