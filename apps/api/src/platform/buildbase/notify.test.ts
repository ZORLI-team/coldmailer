// T-038: the facade's `notify` (F-031) against the fake BuildBase: the SDK's
// notification call on the service credential (the session the org API token was exchanged for,
// CR-116), the admins of a workspace,
// and how BuildBase's refusals are read.
import { AppError } from "@ce/core/errors";
import { createLogger } from "@ce/core/logger";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import { createBuildBaseHttp } from "./http.ts";
import { createBuildBaseNotifier } from "./notify.ts";

function standalone(answer?: (request: Request) => Response | null) {
  const fake = createFakeBuildBase({ clock: new FakeClock() });
  const seeded = seedWorkspace(fake, {
    name: "Brightside",
    owner: { email: "sam@example.com" },
    members: [
      { email: "ana@example.com", role: "admin" },
      { email: "lee@example.com", role: "editor" },
    ],
  });
  const send: typeof fetch = (input, init) => {
    const request = new Request(input, init);
    return Promise.resolve(answer?.(request.clone()) ?? null).then(
      (given) => given ?? fake.fetch(request),
    );
  };
  const server = { serverUrl: fake.baseUrl, orgId: fake.config.orgId, clientId: "c" };
  const http = createBuildBaseHttp(server, send);
  const sessionId = fake.serviceSession();
  const logs: Record<string, unknown>[] = [];
  const logger = createLogger({
    correlationId: "cor_test",
    sink: (_level, line) => logs.push(JSON.parse(line) as Record<string, unknown>),
  });
  const notifier = createBuildBaseNotifier({
    logger,
    server,
    http,
    service: () =>
      Promise.resolve({
        kind: "service" as const,
        apiToken: fake.config.apiToken,
        sessionId,
        expiresAt: 0,
      }),
    fetch: send,
  });
  return { fake, seeded, notifier, sessionId, logs };
}

const data = { title: "A prospect is interested", message: "Reply to Invoices.", link: "/inbox" };

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  return await promise.then(
    () => null,
    (error: unknown) => (error instanceof AppError ? error.code : "not an AppError"),
  );
}

describe("the facade's notify", () => {
  it("AC-F031-1 sends a BuildBase notification event to one person with the service credential", async () => {
    const { fake, seeded, notifier, sessionId } = standalone();
    const lee = seeded.members.get("lee@example.com");
    if (lee === undefined) throw new Error("seed failed");
    const result = await notifier.send({
      workspaceId: seeded.workspace._id,
      event: "reply_interested",
      userId: lee._id,
      data,
    });
    expect(result).toEqual({ sent: true, email: true, push: false, reason: null });
    expect(fake.state.notifications).toEqual([
      expect.objectContaining({
        event: "reply_interested",
        userId: lee._id,
        recipients: [lee._id],
        data,
      }),
    ]);
    const [request] = fake.requestsTo("/notifications/send");
    // The exchanged service session, never the bare token as a Bearer.
    expect(request?.orgToken).toBeUndefined();
    expect(request?.sessionId).toBe(sessionId);
  });

  it("AC-F031-1 names a workspace's admins: its creator and the members with the admin role", async () => {
    const { seeded, notifier } = standalone();
    const ana = seeded.members.get("ana@example.com");
    expect((await notifier.admins(seeded.workspace._id)).sort()).toEqual(
      [seeded.owner._id, ana?._id].sort(),
    );
    expect(await notifier.workspaceOf(seeded.owner._id)).toBe(seeded.workspace._id);
    expect(await notifier.workspaceOf("0123456789abcdef01234567")).toBeNull();
  });

  it("AC-F031-2 a refused or unknown workspace is not sent; a refused org token is permanent; a 5xx is retried", async () => {
    let status = 404;
    const { seeded, notifier } = standalone((request) =>
      request.url.endsWith("/notifications/send") ? new Response("{}", { status }) : null,
    );
    const request = {
      workspaceId: seeded.workspace._id,
      event: "x",
      userId: seeded.owner._id,
      data,
    };
    expect(await notifier.send(request)).toEqual({
      sent: false,
      email: false,
      push: false,
      reason: "not_reachable",
    });
    status = 401;
    expect(await codeOf(notifier.send(request))).toBe("buildbase.api_token_refused");
    status = 502;
    expect(await codeOf(notifier.send(request))).toBe("dependency.unavailable");
    status = 200;
    expect(await codeOf(notifier.send(request))).toBe("dependency.unavailable");
  });

  it("CR-165 logs BuildBase's own reason for a refusal, with addresses masked", async () => {
    const { seeded, notifier, logs } = standalone((request) =>
      request.url.endsWith("/notifications/send")
        ? Response.json(
            {
              success: false,
              code: "NOTIFICATION_EVENT_NOT_SET_UP",
              message: "Not set up for this app. Ask sam@example.com to add it.",
            },
            { status: 403 },
          )
        : null,
    );
    const workspaceId = seeded.workspace._id;
    await notifier.send({ workspaceId, event: "research_finished", userId: "u", data });
    expect(logs).toEqual([
      expect.objectContaining({
        level: "warn",
        msg: "notification refused by BuildBase",
        notification: "research_finished",
        status: 403,
        code: "NOTIFICATION_EVENT_NOT_SET_UP",
        answer: expect.stringContaining("Not set up for this app.") as string,
      }),
    ]);
    expect(JSON.stringify(logs)).not.toContain("sam@example.com");
  });

  it("AC-F031-2 reads BuildBase's envelope, and keeps only a short reason code", async () => {
    const body = { success: true, data: { sent: false, reason: "event disabled!" } };
    const { seeded, notifier } = standalone((request) =>
      request.url.endsWith("/notifications/send") ? Response.json(body) : null,
    );
    expect(
      await notifier.send({ workspaceId: seeded.workspace._id, event: "x", userId: "u", data }),
    ).toEqual({ sent: false, email: false, push: false, reason: "not_sent" });
  });
});
