// T-064: hosted mode's rules (F-050) over the fake BuildBase. Work is charged
// by holding credits first and settling at its Workers AI tokens and Browser
// Run time, and refused before it starts without credits. Plans gate features
// and count limits. In self-host mode nothing reaches BuildBase.
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { ModelKeySource } from "@ce/core/models";
import { fakeBrowserRun } from "@ce/testing/browser";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import type { ModelRunner } from "../../features/models/index.ts";
import { createBilling, forgetPlans } from "./billing.ts";
import { FULL_PLAN, hostedOn } from "./fixtures/hosted.ts";
import {
  creditsOf,
  creditsRefusedRunner,
  meteredBrowser,
  meteredRunner,
  newMeter,
} from "./meter.ts";
import type { BillingMode } from "./mode.ts";

const WORKSPACE = "ws_01JBILLING0000000000000000" as Id<"ws">;

function billed(mode: BillingMode = "hosted") {
  forgetPlans();
  const clock = new FakeClock(Date.UTC(2026, 10, 19));
  const fake = createFakeBuildBase({ clock });
  const seeded = seedWorkspace(fake, { name: "Brightside", owner: { email: "sam@example.com" } });
  const hosted = hostedOn(fake, clock, seeded.workspace._id);
  fake.setPlan(hosted.buildBaseId, FULL_PLAN);
  const billing = createBilling({
    mode: () => Promise.resolve(mode),
    buildBase: () => Promise.resolve(hosted.buildBase),
    buildBaseIdOf: () => Promise.resolve(hosted.buildBaseId),
    now: () => clock.now(),
  });
  return { ...hosted, billing };
}

/** A runner whose every answer used `tokens` on `provider`. */
function runnerOn(
  provider: string,
  tokens = { input: 1500, output: 600 },
  keySource?: ModelKeySource,
): ModelRunner {
  const answer = {
    tokens,
    model: "m",
    provider,
    ...(keySource === undefined ? {} : { keySource }),
  };
  return {
    chat: () => Promise.resolve({ ...answer, text: "hi" }),
    structured: () => Promise.resolve({ ...answer, value: {} as never }),
    embed: () => Promise.resolve({ ...answer, vectors: [] }),
  };
}

const call = {
  workspaceId: WORKSPACE,
  task: "research",
  promptVersion: "v1",
  correlationId: "cor",
} as const;
const work = { key: "research:run:extract", credits: 10, description: "Research: extract" };

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  return await promise.then(
    () => null,
    (error: unknown) => (error instanceof AppError ? error.code : "not an AppError"),
  );
}

describe("charging work to credits", () => {
  it("AC-F050-1 holds credits before the work and settles at the Workers AI tokens it used", async () => {
    const t = billed();
    t.credits(100);
    const seen: unknown[] = [];
    const answer = await t.billing.charge(WORKSPACE, work, async (charge) => {
      seen.push(t.fake.state.credits.get(t.buildBaseId)?.held);
      const runner = charge.runner(runnerOn("workers-ai"));
      await runner.structured(call, {
        messages: [],
        schemaName: "x",
        schema: undefined as never,
      });
      await runner.chat(call, { messages: [] });
      return "done";
    });
    expect(answer).toBe("done");
    expect(seen).toEqual([10]);
    // 4200 tokens at 1000 a credit, rounded up.
    expect(t.holds()).toEqual([
      { key: "research:run:extract", amount: 10, status: "settled", settled: 5 },
    ]);
    expect(t.fake.state.credits.get(t.buildBaseId)).toMatchObject({ available: 95, held: 0 });
  });

  it("AC-F050-1 calls on a workspace's own provider key are not charged; unused holds are released", async () => {
    const t = billed();
    t.credits(100);
    await t.billing.charge(WORKSPACE, work, async (charge) => {
      await charge.runner(runnerOn("openai")).chat(call, { messages: [] });
    });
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
      await charge.runner(runnerOn("workers-ai", { input: 900, output: 0 })).chat(call, {
        messages: [],
      });
      throw new Error("boom");
    });
    await expect(failed).rejects.toThrow("boom");
    expect(t.holds()).toEqual([{ key: work.key, amount: 10, status: "settled", settled: 1 }]);
  });

  it("CR-069 CR-072 Browser Run time is charged, answered or not", async () => {
    const t = billed();
    t.credits(100);
    const browser = fakeBrowserRun();
    browser.page("https://northwind.example/", { html: "<p>Hi</p>" });
    await t.billing.charge(WORKSPACE, work, async (charge) => {
      const slow = {
        quickAction: async (...args: Parameters<typeof browser.binding.quickAction>) => {
          t.clock.advance(25_000);
          return await browser.binding.quickAction(...args);
        },
      };
      await charge.browser(slow).quickAction("content", { url: "https://northwind.example/" });
    });
    expect(t.holds()).toEqual([{ key: work.key, amount: 10, status: "settled", settled: 3 }]);
  });
});

describe("meters", () => {
  it("CR-051 counts Workers AI tokens only, and rounds each part up", async () => {
    const meter = newMeter();
    await meteredRunner(runnerOn("workers-ai", { input: 10, output: 5 }), meter).embed(call, {
      texts: [],
    });
    await meteredRunner(runnerOn("anthropic"), meter).chat(call, { messages: [] });
    expect(meter).toEqual({ tokens: 15, browserMs: 0 });
    expect(creditsOf(meter)).toBe(1);
    expect(creditsOf({ tokens: 0, browserMs: 0 })).toBe(0);
    expect(creditsOf({ tokens: 2001, browserMs: 10_001 })).toBe(5);
  });

  it("CR-139 counts by whose key paid: the instance's key counts on any provider, the workspace's never", async () => {
    const meter = newMeter();
    const tokens = { input: 100, output: 20 };
    await meteredRunner(runnerOn("anthropic", tokens, "instance"), meter).chat(call, {
      messages: [],
    });
    expect(meter.tokens).toBe(120);
    await meteredRunner(runnerOn("workers-ai", tokens, "workspace"), meter).chat(call, {
      messages: [],
    });
    await meteredRunner(runnerOn("openai", tokens, "workspace"), meter).chat(call, {
      messages: [],
    });
    expect(meter.tokens).toBe(120);
    await meteredRunner(runnerOn("workers-ai", tokens, "platform"), meter).chat(call, {
      messages: [],
    });
    expect(meter.tokens).toBe(240);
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

  it("AC-F050-1 a workspace out of credits gets the spend cap refusal from every model call", async () => {
    expect(await codeOf(creditsRefusedRunner().chat(call, { messages: [] }))).toBe(
      "model.spend_cap_reached",
    );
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
      await charge.runner(runnerOn("workers-ai")).chat(call, { messages: [] });
      return "ran";
    });
    expect(ran).toBe("ran");
    for (const feature of ["autopilot", "mcp_writes", "tracking"] as const)
      expect(await t.billing.allows(WORKSPACE, feature)).toBe(true);
    await t.billing.claim(WORKSPACE, "mailboxes", "mbx_1");
    await t.billing.release(WORKSPACE, "mailboxes", "mbx_1");
    expect(t.fake.state.requests).toEqual([]);
  });
});
