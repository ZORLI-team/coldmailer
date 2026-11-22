// T-064: the facade's billing calls (F-050) against the fake BuildBase: credit
// holds reserved, settled and released on the SDK's routes with the service
// credential, a workspace's plan read from its subscription, and claims on a
// plan's limits; BuildBase's refusals read as the SDK documents them.
import { AppError } from "@ce/core/errors";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import { createBuildBaseBilling } from "../buildbase/index.ts";
import { buildBaseBillingOver, hostedOn } from "./fixtures/hosted.ts";

function standalone() {
  const clock = new FakeClock(Date.UTC(2026, 10, 19));
  const fake = createFakeBuildBase({ clock });
  const seeded = seedWorkspace(fake, { name: "Brightside", owner: { email: "sam@example.com" } });
  return hostedOn(fake, clock, seeded.workspace._id);
}

const reserve = (key: string, amount = 10) => ({
  amount,
  ttlSeconds: 900,
  description: "Research: extract",
  idempotencyKey: key,
});

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  return await promise.then(
    () => null,
    (error: unknown) => (error instanceof AppError ? error.code : "not an AppError"),
  );
}

describe("the facade's credit holds", () => {
  it("AC-F050-1 reserves before work and settles at what it used, on the session exchanged for the org API token", async () => {
    const hosted = standalone();
    hosted.credits(100);
    const hold = await hosted.buildBase.reserve(hosted.buildBaseId, reserve("research:a:extract"));
    if ("short" in hold) throw new Error("expected a hold");
    expect(hosted.fake.state.credits.get(hosted.buildBaseId)).toMatchObject({
      available: 90,
      held: 10,
    });
    await hosted.buildBase.settle(hosted.buildBaseId, hold, 3);
    expect(hosted.fake.state.credits.get(hosted.buildBaseId)).toMatchObject({
      available: 97,
      held: 0,
      totalConsumed: 3,
    });
    expect(hosted.holds()).toEqual([
      { key: "research:a:extract", amount: 10, status: "settled", settled: 3 },
    ]);
    const requests = hosted.fake.requestsTo("/credits/");
    expect(requests).toHaveLength(2);
    // Never the bare token as a Bearer (the real server refuses it), never a person's session.
    expect(requests.every((request) => request.orgToken === undefined)).toBe(true);
    const kinds = requests.map(
      (request) => hosted.fake.state.sessions.get(request.sessionId ?? "")?.kind,
    );
    expect(kinds).toEqual(["service", "service"]);
  });

  it("AC-F050-1 a retry with the same key answers the same hold, and settling a closed hold is fine", async () => {
    const hosted = standalone();
    hosted.credits(100);
    const first = await hosted.buildBase.reserve(hosted.buildBaseId, reserve("draft:evt_1"));
    const again = await hosted.buildBase.reserve(hosted.buildBaseId, reserve("draft:evt_1"));
    expect(again).toMatchObject({ holdId: (first as { holdId: string }).holdId });
    if ("short" in first) throw new Error("expected a hold");
    await hosted.buildBase.settle(hosted.buildBaseId, first, 2);
    await hosted.buildBase.settle(hosted.buildBaseId, first, 2);
    await hosted.buildBase.release(hosted.buildBaseId, first.holdId);
    expect(hosted.fake.state.credits.get(hosted.buildBaseId)).toMatchObject({ available: 98 });
  });

  it("AC-F050-1 too few credits is a refusal with what is available, not an error", async () => {
    const hosted = standalone();
    hosted.credits(4);
    expect(await hosted.buildBase.reserve(hosted.buildBaseId, reserve("k"))).toEqual({
      short: true,
      available: 4,
    });
    expect(hosted.holds()).toEqual([]);
  });

  it("AC-F050-1 work that cost more than is left takes what the hold holds", async () => {
    const hosted = standalone();
    hosted.credits(12);
    const hold = await hosted.buildBase.reserve(hosted.buildBaseId, reserve("k"));
    if ("short" in hold) throw new Error("expected a hold");
    await hosted.buildBase.settle(hosted.buildBaseId, hold, 50);
    expect(hosted.fake.state.credits.get(hosted.buildBaseId)).toMatchObject({
      available: 2,
      totalConsumed: 10,
    });
  });

  it("AC-F050-1 releasing gives the whole hold back", async () => {
    const hosted = standalone();
    hosted.credits(30);
    const hold = await hosted.buildBase.reserve(hosted.buildBaseId, reserve("k"));
    if ("short" in hold) throw new Error("expected a hold");
    await hosted.buildBase.release(hosted.buildBaseId, hold.holdId);
    expect(hosted.fake.state.credits.get(hosted.buildBaseId)).toMatchObject({
      available: 30,
      held: 0,
    });
  });
});

describe("the facade's plans and limits", () => {
  it("AC-F050-3 reads the workspace's plan: its features and limits", async () => {
    const hosted = standalone();
    hosted.fake.setPlan(hosted.buildBaseId, {
      planSlug: "starter",
      features: { tracking: true, mcp_writes: false },
      limits: { mailboxes: 2 },
    });
    expect(await hosted.buildBase.entitlement(hosted.buildBaseId)).toEqual({
      planSlug: "starter",
      features: { tracking: true, mcp_writes: false },
      limits: { mailboxes: 2 },
    });
  });

  it("AC-F050-3 a workspace with no plan has nothing on", async () => {
    const hosted = standalone();
    expect(await hosted.buildBase.entitlement(hosted.buildBaseId)).toEqual({
      planSlug: null,
      features: {},
      limits: {},
    });
  });

  it("AC-F050-2 claims count against the plan's limit; a claim is given back and taken again", async () => {
    const hosted = standalone();
    hosted.fake.setPlan(hosted.buildBaseId, {
      planSlug: "starter",
      features: {},
      limits: { mailboxes: 2 },
    });
    const claim = (id: string) => hosted.buildBase.claim(hosted.buildBaseId, "mailboxes", id);
    expect(await claim("mbx_1")).toBe(true);
    expect(await claim("mbx_1")).toBe(true);
    expect(await claim("mbx_2")).toBe(true);
    expect(await claim("mbx_3")).toBe(false);
    await hosted.buildBase.releaseClaim(hosted.buildBaseId, "mailboxes", "mbx_1");
    await hosted.buildBase.releaseClaim(hosted.buildBaseId, "mailboxes", "mbx_1");
    expect(await claim("mbx_3")).toBe(true);
    expect(await hosted.buildBase.claim(hosted.buildBaseId, "tracking_domains", "dom_1")).toBe(
      false,
    );
  });

  it("CL-SEC refuses nothing silently: a refused service session is buildbase.api_token_refused, an outage dependency.unavailable", async () => {
    const hosted = standalone();
    const server = { serverUrl: hosted.fake.baseUrl, orgId: hosted.fake.config.orgId };
    const refused = createBuildBaseBilling({
      server,
      service: () =>
        Promise.resolve({
          kind: "service",
          apiToken: "wrong:token",
          sessionId: "not-a-session",
          expiresAt: 0,
        }),
      fetch: (input, init) => hosted.fake.fetch(input, init),
    });
    expect(await codeOf(refused.entitlement(hosted.buildBaseId))).toBe(
      "buildbase.api_token_refused",
    );
    const down = createBuildBaseBilling({
      server,
      service: () =>
        Promise.resolve({
          kind: "service",
          apiToken: hosted.fake.config.apiToken,
          sessionId: hosted.fake.serviceSession(),
          expiresAt: 0,
        }),
      fetch: () => Promise.resolve(new Response("busy", { status: 503 })),
    });
    expect(await codeOf(down.reserve(hosted.buildBaseId, reserve("k")))).toBe(
      "dependency.unavailable",
    );
    expect(await codeOf(buildBaseBillingOver(hosted.fake).entitlement("f".repeat(24)))).toBe(
      "dependency.unavailable",
    );
  });
});
