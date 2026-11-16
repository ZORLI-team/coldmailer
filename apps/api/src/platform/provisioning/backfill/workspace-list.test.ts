// T-078: the facade's read of the organisation's workspaces with the service
// credential (`GET /api/v1/public/workspaces` with the org API token as the
// Bearer), against the fake BuildBase and hand-made answers. That the real
// server takes an org token on this route is CR-009's open question.
import { AppError } from "@ce/core/errors";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { afterEach, describe, expect, it } from "vitest";
import {
  createServiceSessions,
  forgetServiceSessions,
  listWorkspaces,
  type ServiceSession,
} from "../../buildbase/index.ts";

afterEach(() => {
  forgetServiceSessions();
});

function organisation(options: { orgTokenOnPublicRoutes?: boolean } = {}) {
  const clock = new FakeClock();
  const fake = createFakeBuildBase({ clock, ...options });
  const server = {
    serverUrl: fake.baseUrl,
    orgId: fake.config.orgId,
    clientId: fake.config.clientId,
  };
  const sessions = createServiceSessions({
    apiToken: () => Promise.resolve(fake.config.apiToken),
    now: () => clock.now(),
    account: `${fake.baseUrl}|${fake.config.orgId}`,
  });
  return { fake, server, sessions };
}

const SESSION: ServiceSession = {
  kind: "service",
  apiToken: "0123456789abcdef01234567:svc",
  expiresAt: 0,
};
const SERVER = { serverUrl: "https://buildbase.test/" };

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
    // The owner belongs to neither: the org API token still sees both.
    const session = await sessions.current();
    expect(await listWorkspaces(server, session, fake.fetch)).toEqual([first._id, second._id]);
    const [request] = fake.requestsTo("/api/v1/public/workspaces");
    expect(request).toMatchObject({ orgToken: true });
    expect(request?.sessionId).toBeUndefined();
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
    let authorization: string | null = null;
    await listWorkspaces(SERVER, SESSION, (input, init) => {
      asked = input instanceof Request ? input.url : input.toString();
      authorization = new Headers(init?.headers).get("authorization");
      return Promise.resolve(Response.json([]));
    });
    expect(asked).toBe("https://buildbase.test/api/v1/public/workspaces");
    expect(authorization).toBe(`Bearer ${SESSION.apiToken}`);
  });

  it("T-078 a 401 (the real server's answer to an org token here, CR-009) is buildbase.api_token_refused and forgets the cached token", async () => {
    const { fake, server, sessions } = organisation({ orgTokenOnPublicRoutes: false });
    const session = await sessions.current();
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
