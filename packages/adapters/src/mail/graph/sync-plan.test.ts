// T-056: how often a Microsoft 365 mailbox's subscription is renewed and its
// delta links are read (AC-F044-2).
import {
  CATCHUP_SYNC_MINUTES,
  GRAPH_SUBSCRIPTION_LIFETIME_HOURS,
  GRAPH_SUBSCRIPTION_RENEW_HOURS,
} from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { graphSyncPlan } from "./sync-plan.ts";

describe("the Microsoft 365 sync plan", () => {
  it("AC-F044-2 renews the subscription every GRAPH_SUBSCRIPTION_RENEW_HOURS, before it ends, and still catches up", () => {
    const plan = graphSyncPlan();
    expect(plan.renewSubscriptionEverySeconds).toBe(GRAPH_SUBSCRIPTION_RENEW_HOURS * 3600);
    expect(plan.subscriptionLifetimeSeconds).toBe(GRAPH_SUBSCRIPTION_LIFETIME_HOURS * 3600);
    expect(plan.subscriptionLifetimeSeconds).toBeGreaterThan(plan.renewSubscriptionEverySeconds);
    // Outlook keeps a message subscription at most 4230 minutes.
    expect(plan.subscriptionLifetimeSeconds).toBeLessThanOrEqual(4230 * 60);
    expect(plan.readEverySeconds).toBe(CATCHUP_SYNC_MINUTES * 60);
  });
});
