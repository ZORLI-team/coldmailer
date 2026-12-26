// T-064: hosted mode's rules (F-050) over the fake BuildBase. Work is charged
// by holding credits first and settling at its Browser Run time, and refused
// before it starts without credits. Plans gate features and count limits. In self-host mode nothing reaches BuildBase.
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { fakeBrowserRun } from "@ce/testing/browser";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import type { BrowserQuickActions } from "../../workflows/research/fetch/browser.ts";
import { createBilling, forgetPlans, type BillingDeps } from "./billing.ts";
import { FULL_PLAN, hostedOn } from "./fixtures/hosted.ts";
import { creditsOf, meteredBrowser, newMeter } from "./meter.ts";
import type { BillingMode } from "./mode.ts";

const WORKSPACE = "ws_01JBILLING0000000000000000" as Id<"ws">;

function billed(mode: BillingMode = "hosted") {
  forgetPlans();
  const clock = new FakeClock(Date.UTC(2026, 10, 19));
  const fake = createFakeBuildBase({ clock });
  const seeded = seedWorkspace(fake, { name: "Brightside", owner: { email: "sam@example.com" } });
  const hosted = hostedOn(fake, clock, seeded.workspace._id);
  fake.setPlan(hosted.buildBaseId, FULL_PLAN);
  const deps: BillingDeps = {
    mode: () => Promise.resolve(mode),
    buildBase: () => Promise.resolve(hosted.buildBase),
    buildBaseIdOf: () => Promise.resolve(hosted.buildBaseId),
    now: () => clock.now(),
    notClosed: () => undefined,
  };
  return { ...hosted, deps, billing: createBilling(deps) };
}

const PAGE = "https://northwind.example/";

/** Browser Run, each read taking `ms`. */
function browserTaking(clock: FakeClock, ms: number): BrowserQuickActions {
  const browser = fakeBrowserRun();
  browser.page(PAGE, { html: "<p>Hi</p>" });
  return {
    quickAction: async (action, options) => {
      clock.advance(ms);
      return await browser.binding.quickAction(action, options);
    },
  };
}

const work = { key: "research:run:pages", credits: 10, description: "Research: read pages" };

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  return await promise.then(
    () => null,
    (error: unknown) => (error instanceof AppError ? error.code : "not an AppError"),
  );
}

describe("charging work to credits", () => {
  it("AC-F050-1 CR-072 holds credits before the work and settles at the Browser Run time it used", async () => {
    const t = billed();
    t.credits(100);
    const seen: unknown[] = [];
    const answer = await t.billing.charge(WORKSPACE, work, async (charge) => {
      seen.push(t.fake.state.credits.get(t.buildBaseId)?.held);
      const browser = charge.browser(browserTaking(t.clock, 12_500));
      await browser.quickAction("content", { url: PAGE });
      await browser.quickAction("content", { url: PAGE });
      return "done";
    });
    expect(answer).toBe("done");
    expect(seen).toEqual([10]);
    // 25 seconds at 10 a credit, rounded up.
    expect(t.holds()).toEqual([
      { key: "research:run:pages", amount: 10, status: "settled", settled: 3 },
    ]);
    expect(t.fake.state.credits.get(t.buildBaseId)).toMatchObject({ available: 97, held: 0 });
  });

  it("AC-F050-1 work that used no browser gives its hold back whole", async () => {
    const t = billed();
    t.credits(100);
    await t.billing.charge(WORKSPACE, work, () => Promise.resolve());
    expect(t.holds()).toEqual([
      { key: work.key, amount: 10, status: "released", settled: undefined },
    ]);
    expect(t.fake.state.credits.get(t.buildBaseId)).toMatchObject({ available: 100 });
  });

  it("AC-F050-1 without enough credits the work never starts and the refusal says why", async () => {
    const t = billed();
    t.credits(3);
    let ran = false;
    const refused = t.billing.charge(WORKSPACE, work, () => {
      ran = true;
      return Promise.resolve();
    });
    const error = await refused.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "billing.insufficient_credits",
      status: 402,
      details: { needed: 10, available: 3 },
    });
    expect((error as AppError).message).toMatch(/run out of credits/);
    expect(ran).toBe(false);
  });

  it("AC-F050-1 work that fails is settled at what it used, and the failure is passed on", async () => {
    const t = billed();
    t.credits(100);
    const failed = t.billing.charge(WORKSPACE, work, async (charge) => {
      await charge.browser(browserTaking(t.clock, 4000)).quickAction("content", { url: PAGE });
      throw new Error("boom");
    });
    await expect(failed).rejects.toThrow("boom");
    expect(t.holds()).toEqual([{ key: work.key, amount: 10, status: "settled", settled: 1 }]);
  });
});

describe("meters", () => {
  it("CR-051 rounds the time up to whole credits", () => {
    expect(creditsOf({ browserMs: 0 })).toBe(0);
    expect(creditsOf({ browserMs: 1 })).toBe(1);
    expect(creditsOf({ browserMs: 10_001 })).toBe(2);
  });

  it("CR-069 times a failed Browser Run read too", async () => {
    const meter = newMeter();
    let at = 0;
    const failing = meteredBrowser(
      {
        quickAction: () => {
          at += 4000;
          return Promise.reject(new Error("closed"));
        },
      },
      meter,
      () => at,
    );
    await expect(failing.quickAction("content", { url: "https://a.example/" })).rejects.toThrow();
    expect(meter.browserMs).toBe(4000);
  });
});

describe("plans", () => {
  it("AC-F050-3 gates autopilot, MCP write tools and tracking by the workspace's plan", async () => {
    const t = billed();
    t.fake.setPlan(t.buildBaseId, {
      planSlug: "starter",
      features: { tracking: true, mcp_writes: false },
      limits: {},
    });
    expect(await t.billing.allows(WORKSPACE, "tracking")).toBe(true);
    expect(await t.billing.allows(WORKSPACE, "mcp_writes")).toBe(false);
    expect(await t.billing.allows(WORKSPACE, "autopilot")).toBe(false);
    expect(await t.billing.allowsBuildBase(t.buildBaseId, "tracking")).toBe(true);
  });

  it("AC-F050-3 keeps a plan for BILLING_PLAN_CACHE_SECONDS, then reads it again", async () => {
    const t = billed();
    expect(await t.billing.allows(WORKSPACE, "tracking")).toBe(true);
    t.fake.setPlan(t.buildBaseId, { planSlug: "free", features: {}, limits: {} });
    expect(await t.billing.allows(WORKSPACE, "tracking")).toBe(true);
    t.clock.advance(61_000);
    expect(await t.billing.allows(WORKSPACE, "tracking")).toBe(false);
    expect(t.fake.requestsTo("/subscription")).toHaveLength(2);
  });

  it("AC-F050-2 counts mailboxes and tracking domains against the plan's limits", async () => {
    const t = billed();
    t.fake.setPlan(t.buildBaseId, {
      planSlug: "starter",
      features: {},
      limits: { mailboxes: 1, tracking_domains: 1 },
    });
    await t.billing.claim(WORKSPACE, "mailboxes", "mbx_1");
    expect(await codeOf(t.billing.claim(WORKSPACE, "mailboxes", "mbx_2"))).toBe(
      "billing.limit_reached",
    );
    await t.billing.release(WORKSPACE, "mailboxes", "mbx_1");
    await t.billing.claim(WORKSPACE, "mailboxes", "mbx_2");
    await t.billing.claim(WORKSPACE, "tracking_domains", "dom_1");
    expect(await codeOf(t.billing.claim(WORKSPACE, "tracking_domains", "dom_2"))).toBe(
      "billing.limit_reached",
    );
  });
});

describe("self-host mode", () => {
  it("AC-F050-4 charges nothing, turns every feature on and counts nothing, without asking BuildBase", async () => {
    const t = billed("self_host");
    t.credits(0);
    t.fake.setPlan(t.buildBaseId, { planSlug: null, features: {}, limits: {} });
    const ran = await t.billing.charge(WORKSPACE, work, async (charge) => {
      await charge.browser(browserTaking(t.clock, 1000)).quickAction("content", { url: PAGE });
      return "ran";
    });
    expect(ran).toBe("ran");
    for (const feature of ["autopilot", "mcp_writes", "tracking"] as const)
      expect(await t.billing.allows(WORKSPACE, feature)).toBe(true);
    await t.billing.claim(WORKSPACE, "mailboxes", "mbx_1");
    await t.billing.release(WORKSPACE, "mailboxes", "mbx_1");
    expect(t.fake.state.requests).toEqual([]);
  });

  it("CR-223 work that was done stands when its credits cannot be settled, and its own failure is not hidden", async () => {
    const t = billed();
    t.credits(100);
    const settled: unknown[] = [];
    const billing = createBilling({
      ...t.deps,
      buildBase: () =>
        Promise.resolve({
          ...t.buildBase,
          release: () => Promise.reject(new AppError(CORE_ERRORS.unavailable)),
        }),
      notClosed: (_error, closed) => settled.push(closed),
    });
    await expect(billing.charge(WORKSPACE, work, () => Promise.resolve("done"))).resolves.toBe(
      "done",
    );
    const own = billing.charge(WORKSPACE, { ...work, key: "research:run:2" }, () =>
      Promise.reject(new AppError(CORE_ERRORS.conflict)),
    );
    expect(await codeOf(own)).toBe(CORE_ERRORS.conflict.code);
    expect(settled).toEqual([
      { key: work.key, credits: 0 },
      { key: "research:run:2", credits: 0 },
    ]);
  });
});
