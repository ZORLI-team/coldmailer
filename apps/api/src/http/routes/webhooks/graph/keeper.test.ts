// T-056: the subscription keeper (AC-F044-2), run as the every-minute Cron
// job does, against local D1 and KV, the fake Microsoft 365 (whose URL
// validation goes through the real webhook route) and a fake clock.
import {
  GRAPH_SUBSCRIPTION_LIFETIME_HOURS,
  GRAPH_SUBSCRIPTION_RENEW_HOURS,
} from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { CRON_JOBS } from "../../../../cron/index.ts";
import { clock, useMailboxesApi } from "../../../../features/mailboxes/fixtures/mailboxes-api.ts";
import { API_ORIGIN } from "../../../fixtures/http.ts";
import {
  deliver,
  graph,
  keep,
  keeperLogs,
  microsoftMailbox,
  recordFor,
  subscriptionOf,
  useGraphWebhooks,
} from "./fixtures/graph-api.ts";

useMailboxesApi();
useGraphWebhooks();

const HOUR = 3_600_000;

describe("the Graph subscription keeper", () => {
  it("AC-F044-2 subscribes a connected Microsoft mailbox, its URLs validated by the webhook, keeping only the clientState's hash", async () => {
    const { mailboxId, address } = await microsoftMailbox();
    const summary = await keep();
    expect(summary.made).toBeGreaterThanOrEqual(1);
    const subscription = subscriptionOf(address);
    expect(subscription).toMatchObject({
      notificationUrl: `${API_ORIGIN}/v1/webhooks/graph/notifications`,
      lifecycleNotificationUrl: `${API_ORIGIN}/v1/webhooks/graph/lifecycle`,
      resource: "me/mailFolders('inbox')/messages",
      changeType: "created",
      expiresAt: clock.now() + GRAPH_SUBSCRIPTION_LIFETIME_HOURS * HOUR,
    });
    const record = await recordFor(mailboxId);
    expect(record).toMatchObject({ subscriptionId: subscription?.id, action: "renew" });
    expect(JSON.stringify(record)).not.toContain(subscription?.clientState ?? "missing");
    expect(record?.clientStateHash).toMatch(/^[0-9a-f]{64}$/);
    expect(Object.keys(CRON_JOBS["* * * * *"] ?? {})).toContain("graph_subscriptions");
  });

  it("AC-F044-2 renews the subscription every GRAPH_SUBSCRIPTION_RENEW_HOURS, not before", async () => {
    const { mailboxId, address } = await microsoftMailbox();
    await keep();
    const first = subscriptionOf(address);
    clock.advance((GRAPH_SUBSCRIPTION_RENEW_HOURS - 1) * HOUR);
    await keep();
    expect(subscriptionOf(address)?.expiresAt).toBe(first?.expiresAt);
    clock.advance(HOUR);
    await keep();
    const renewed = subscriptionOf(address);
    expect(renewed?.id).toBe(first?.id);
    expect(renewed?.expiresAt).toBe(clock.now() + GRAPH_SUBSCRIPTION_LIFETIME_HOURS * HOUR);
    expect((await recordFor(mailboxId))?.dueAt).toBe(
      clock.now() + GRAPH_SUBSCRIPTION_RENEW_HOURS * HOUR,
    );
  });

  it("AC-F044-2 reauthorizationRequired is reauthorized and renewed; subscriptionRemoved is made again", async () => {
    const { address } = await microsoftMailbox();
    await keep();
    const first = subscriptionOf(address);
    const asked = graph.lifecycleNotification(first?.id ?? "", "reauthorizationRequired");
    expect((await deliver(asked)).status).toBe(202);
    await keep();
    expect(subscriptionOf(address)).toMatchObject({
      id: first?.id,
      reauthorizationRequired: false,
    });

    const removed = graph.lifecycleNotification(first?.id ?? "", "subscriptionRemoved");
    expect((await deliver(removed)).status).toBe(202);
    await keep();
    const again = subscriptionOf(address);
    expect(again?.id).toEqual(expect.any(String));
    expect(again?.id).not.toBe(first?.id);
    // The old subscription's secret opens nothing on the new one.
    const [stale] = graph.changeNotifications(address, { clientState: first?.clientState ?? null });
    expect((await deliver(stale ?? new Request(API_ORIGIN))).status).toBe(401);
    const [fresh] = graph.changeNotifications(address);
    expect((await deliver(fresh ?? new Request(API_ORIGIN))).status).toBe(202);
  });

  it("AC-F044-2 a subscription Graph no longer knows is made again at renewal", async () => {
    const { address } = await microsoftMailbox();
    await keep();
    const first = subscriptionOf(address);
    clock.advance((GRAPH_SUBSCRIPTION_LIFETIME_HOURS + 1) * HOUR);
    await keep();
    const again = subscriptionOf(address);
    expect(again?.id).not.toBe(first?.id);
    expect(again?.expiresAt).toBe(clock.now() + GRAPH_SUBSCRIPTION_LIFETIME_HOURS * HOUR);
  });

  it("T-056 drops the subscription of a mailbox that may no longer sync", async () => {
    const { mailboxId, address, archive } = await microsoftMailbox();
    await keep();
    expect(subscriptionOf(address)).not.toBeNull();
    await archive();
    clock.advance(GRAPH_SUBSCRIPTION_RENEW_HOURS * HOUR);
    await keep();
    expect(subscriptionOf(address)).toBeNull();
    expect(await recordFor(mailboxId)).toBeNull();
  });

  it("T-056 waits, logging why, while the API's address or the mailbox's token is unknown", async () => {
    const { mailboxId, address } = await microsoftMailbox();
    keeperLogs.length = 0;
    await keep({ apiBase: null });
    expect(subscriptionOf(address)).toBeNull();
    expect(keeperLogs.some((line) => line.includes("api_base_unknown"))).toBe(true);
    clock.advance(HOUR);
    await keep({ tokens: false });
    expect(keeperLogs.some((line) => line.includes("no_access_token"))).toBe(true);
    expect((await recordFor(mailboxId))?.subscriptionId).toBeNull();
    clock.advance(HOUR);
    await keep();
    expect(subscriptionOf(address)).not.toBeNull();
  });
});
