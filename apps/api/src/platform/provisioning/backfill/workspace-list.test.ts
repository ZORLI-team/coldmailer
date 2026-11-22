// T-078: the facade's read of the organisation's workspaces with the service
// credential (the SDK's `workspace.list()`, `GET /api/v1/public/workspaces`, on
// the session the org API token was exchanged for), against the fake BuildBase
// and hand-made answers. The real server answers that session and refuses the
// bare token as a Bearer (checked 2026-11-21, CR-116).
import { AppError } from "@ce/core/errors";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { afterEach, describe, expect, it } from "vitest";
import {
  createServiceSessions,
  exchangeServiceToken,
  forgetServiceSessions,
  listWorkspaces,
  type ServiceSession,
} from "../../buildbase/index.ts";

afterEach(() => {
  forgetServiceSessions();
});

function organisation() {
  const clock = new FakeClock();
  const fake = createFakeBuildBase({ clock });
  const server = {
    serverUrl: fake.baseUrl,
    orgId: fake.config.orgId,
    clientId: fake.config.clientId,
  };
  const sessions = createServiceSessions({
    apiToken: () => Promise.resolve(fake.config.apiToken),
    now: () => clock.now(),
    account: `${fake.baseUrl}|${fake.config.orgId}`,
    exchange: (token) => exchangeServiceToken(fake.baseUrl, token, fake.fetch),
  });
  return { fake, server, sessions };
}

const SESSION: ServiceSession = {
  kind: "service",
  apiToken: "0123456789abcdef01234567:svc",
  sessionId: "service-session",
  expiresAt: 0,
};
const SERVER = { serverUrl: "https://buildbase.test/", orgId: "0123456789abcdef01234567" };

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return { code: error.code, details: error.details };
    throw error;
  }
  throw new Error("expected a failure");
}

const answering = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("listWorkspaces", () => {
  it("T-078 lists every workspace of the organisation with the service credential", async () => {
    const { fake, server, sessions } = organisation();
    const owner = fake.addUser({ email: "owner@example.com" });
    const first = fake.addWorkspace({ name: "First", createdBy: owner._id });
    const second = fake.addWorkspace({ name: "Second", createdBy: owner._id });
    const session = await sessions.current();
    expect(await listWorkspaces(server, session, fake.fetch)).toEqual([first._id, second._id]);
    const [request] = fake.requestsTo("/api/v1/public/workspaces");
    // The exchanged session, never the bare token as a Bearer.
    expect(request?.orgToken).toBeUndefined();
    expect(request?.sessionId).toBe(session.sessionId);
  });

  it("T-078 reads the bare list and BuildBase's { data } envelope", async () => {
    const id = "0123456789abcdef01234567";
    expect(await listWorkspaces(SERVER, SESSION, answering(200, [{ _id: id, name: "A" }]))).toEqual(
      [id],
    );
    expect(
      await listWorkspaces(SERVER, SESSION, answering(200, { success: true, data: [{ _id: id }] })),
    ).toEqual([id]);
    let asked = "";
    let headers = new Headers();
    await listWorkspaces(SERVER, SESSION, (input, init) => {
      asked = input instanceof Request ? input.url : input.toString();
      headers = new Headers(init?.headers);
      return Promise.resolve(Response.json([]));
    });
    expect(asked).toBe("https://buildbase.test/api/v1/public/workspaces");
    expect(headers.get("x-session-id")).toBe(SESSION.sessionId);
    expect(headers.get("authorization")).toBeNull();
  });

  it("T-078 a 401 (a session BuildBase ended) is buildbase.api_token_refused and forgets the cached token", async () => {
    const { fake, server, sessions } = organisation();
    const session = await sessions.current();
    fake.revokeSession(session.sessionId);
    expect(await failure(listWorkspaces(server, session, fake.fetch))).toEqual({
      code: "buildbase.api_token_refused",
      details: { service: "buildbase", check: "workspace_list", status: 401 },
    });
    expect(await sessions.current()).not.toBe(session);
  });

  it("T-078 no answer, a 5xx or an answer it cannot read is dependency.unavailable", async () => {
    const offline = () => Promise.reject(new Error("offline"));
    for (const send of [
      offline,
      answering(502, {}),
      answering(200, { data: "nope" }),
      answering(200, [{}]),
    ])
      expect((await failure(listWorkspaces(SERVER, SESSION, send))).code).toBe(
        "dependency.unavailable",
      );
  });
});
