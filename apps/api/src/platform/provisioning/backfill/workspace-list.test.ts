// T-078: the facade's read of the organisation's workspaces with the service
// session (`GET /api/v1/public/workspaces`), against the fake BuildBase and
// hand-made answers. The service-session route is CR-009's assumption.
import { AppError } from "@ce/core/errors";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { afterEach, describe, expect, it } from "vitest";
import {
  createBuildBaseHttp,
  createServiceSessions,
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
    http: createBuildBaseHttp(server, fake.fetch),
    apiToken: () => Promise.resolve(fake.config.apiToken),
    now: () => clock.now(),
    account: `${fake.baseUrl}|${fake.config.orgId}`,
  });
  return { fake, server, sessions };
}

const SESSION: ServiceSession = { kind: "service", sessionId: "svc", expiresAt: 0 };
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
  it("T-078 lists every workspace of the organisation with the service session", async () => {
    const { fake, server, sessions } = organisation();
    const owner = fake.addUser({ email: "owner@example.com" });
    const first = fake.addWorkspace({ name: "First", createdBy: owner._id });
    const second = fake.addWorkspace({ name: "Second", createdBy: owner._id });
    // The owner belongs to neither: a service session still sees both.
    const session = await sessions.current();
    expect(await listWorkspaces(server, session, fake.fetch)).toEqual([first._id, second._id]);
    const [request] = fake.requestsTo("/api/v1/public/workspaces");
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
    await listWorkspaces(SERVER, SESSION, (input) => {
      asked = input instanceof Request ? input.url : input.toString();
      return Promise.resolve(Response.json([]));
    });
    expect(asked).toBe("https://buildbase.test/api/v1/public/workspaces");
  });

  it("T-078 a 401 forgets the cached service session and answers dependency.unavailable", async () => {
    const { fake, server, sessions } = organisation();
    const session = await sessions.current();
    const stored = fake.state.sessions.get(session.sessionId);
    if (stored !== undefined) stored.revoked = true;
    expect(await failure(listWorkspaces(server, session, fake.fetch))).toEqual({
      code: "dependency.unavailable",
      details: { service: "buildbase", check: "workspace_list", status: 401 },
    });
    expect((await sessions.current()).sessionId).not.toBe(session.sessionId);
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
