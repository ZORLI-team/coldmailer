/**
 * Hosted mode in the Workers tests: a fake BuildBase whose billing routes
 * the facade's billing calls reach in-process (`fake.fetch`, the service
 * credential the fake accepts), installed with `setBillingOverrides` for the
 * test's work. The mode and the BuildBase id lookup are the Worker's own
 * unless a test names them. Fake values only.
 */
import { createFakeBuildBase, type FakeBuildBase, type FakePlan } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { seedWorkspace } from "@ce/testing/seed";
import { afterEach, beforeEach } from "vitest";
import { createBuildBaseBilling, type BuildBaseBilling } from "../../buildbase/index.ts";
import { forgetPlans } from "../billing.ts";
import type { BillingMode } from "../mode.ts";
import { setBillingOverrides, type BillingOverrides } from "../worker.ts";

/** Every feature on, room for everything. */
export const FULL_PLAN: FakePlan = {
  planSlug: "growth",
  features: { autopilot: true, mcp_writes: true, tracking: true },
  limits: { mailboxes: -1, tracking_domains: -1 },
};

export interface HostedBilling {
  readonly fake: FakeBuildBase;
  readonly clock: FakeClock;
  /** The BuildBase id of the fake's workspace. */
  readonly buildBaseId: string;
  readonly buildBase: BuildBaseBilling;
  /** Sets the workspace's available credits. */
  credits(available: number): void;
  /** The fake's holds, oldest first. */
  holds(): {
    key: string | undefined;
    amount: number;
    status: string;
    settled: number | undefined;
  }[];
}

export function buildBaseBillingOver(fake: FakeBuildBase): BuildBaseBilling {
  return createBuildBaseBilling({
    server: { serverUrl: fake.baseUrl, orgId: fake.config.orgId },
    service: () =>
      Promise.resolve({
        kind: "service",
        apiToken: fake.config.apiToken,
        sessionId: fake.serviceSession(),
        expiresAt: 0,
      }),
    fetch: (input, init) => fake.fetch(input, init),
  });
}

/** A fake BuildBase workspace, with `credits` and a plan, billed in hosted mode. */
export function hostedOn(
  fake: FakeBuildBase,
  clock: FakeClock,
  buildBaseId: string,
): HostedBilling {
  return {
    fake,
    clock,
    buildBaseId,
    buildBase: buildBaseBillingOver(fake),
    credits(available) {
      fake.state.credits.set(buildBaseId, {
        available,
        held: 0,
        totalGranted: available,
        totalConsumed: 0,
        totalExpired: 0,
        totalRefunded: 0,
      });
    },
    holds: () =>
      [...fake.state.holds.values()].map((hold) => ({
        key: hold.idempotencyKey,
        amount: hold.amount,
        status: hold.status,
        settled: hold.settledAmount,
      })),
  };
}

export interface UseHostedOptions {
  /** The mode (hosted by default); `setting` reads the instance's `billing` section. */
  readonly mode?: BillingMode | "setting";
  /** Maps every workspace to the fake's; the provisioning record when false. */
  readonly mapWorkspaces?: boolean;
  readonly fake?: () => FakeBuildBase;
}

/** Installs hosted billing over a fake BuildBase for each test of the file. */
export function useHostedBilling(options: UseHostedOptions = {}): () => HostedBilling {
  let current: HostedBilling | null = null;
  let previous: BillingOverrides = {};
  beforeEach(() => {
    const clock = new FakeClock(Date.UTC(2026, 10, 19));
    const fake = options.fake?.() ?? createFakeBuildBase({ clock });
    const seeded = seedWorkspace(fake, { name: "Hosted", owner: { email: "owner@example.com" } });
    current = hostedOn(fake, clock, seeded.workspace._id);
    current.fake.setPlan(seeded.workspace._id, FULL_PLAN);
    forgetPlans();
    const buildBaseId = seeded.workspace._id;
    previous = setBillingOverrides({
      ...(options.mode === "setting" ? {} : { mode: options.mode ?? "hosted" }),
      buildBase: current.buildBase,
      ...(options.mapWorkspaces === false
        ? {}
        : { buildBaseIdOf: () => Promise.resolve(buildBaseId) }),
    });
  });
  afterEach(() => {
    setBillingOverrides(previous);
    forgetPlans();
  });
  return () => {
    if (current === null) throw new Error("useHostedBilling: no test is running");
    return current;
  };
}
