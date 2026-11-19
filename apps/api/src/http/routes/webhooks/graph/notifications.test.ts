// T-056: Graph's webhooks (AC-F044-3): validation tokens answered as plain
// text, notifications trusted only with their subscription's clientState
// (CL-SEC-03), change notifications and `missed` waking the mailbox's sync
// (mail.notification_received), and the API's address remembered from the
// OAuth callback. Local D1 and KV, the fake Microsoft 365, a fake clock.
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  call,
  logs,
  rowsOf,
  useMailboxesApi,
} from "../../../../features/mailboxes/fixtures/mailboxes-api.ts";
import { API_ORIGIN, errorOf } from "../../../fixtures/http.ts";
import { apiBaseOf, rememberApiBase } from "./base-url.ts";
import {
  deliver,
  graph,
  keep,
  microsoftMailbox,
  subscriptionOf,
  useGraphWebhooks,
} from "./fixtures/graph-api.ts";

useMailboxesApi();
useGraphWebhooks();

const DANA =
  "From: dana@prospect.example\r\nTo: sam@contoso.example\r\nSubject: Hi\r\n\r\nHello\r\n";

async function subscribed() {
  const mailbox = await microsoftMailbox();
  await keep();
  const subscription = subscriptionOf(mailbox.address);
  if (subscription === null) throw new Error("not subscribed");
  return { ...mailbox, subscription };
}

async function wakes(workspaceId: Parameters<typeof rowsOf>[0]) {
  return (await rowsOf(workspaceId)).events.filter(
    (event) => event.type === "mail.notification_received",
  );
}

describe("POST /v1/webhooks/graph/{channel}", () => {
  it("AC-F044-3 answers Graph's validation token as plain text on both URLs, doing nothing else", async () => {
    for (const channel of ["notifications", "lifecycle"]) {
      const token = "Validation: Token-1 <b>";
      const response = await call(
        `/v1/webhooks/graph/${channel}?validationToken=${encodeURIComponent(token)}`,
        null,
        { method: "POST" },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/^text\/plain/);
      expect(await response.text()).toBe(token);
    }
    const empty = await call("/v1/webhooks/graph/notifications?validationToken=", null, {
      method: "POST",
    });
    expect(empty.status).toBe(400);
    expect((await call("/v1/webhooks/graph/other", null, { method: "POST" })).status).toBe(400);
  });

  it("AC-F044-3 a change notification with its subscription's clientState wakes the mailbox's sync", async () => {
    const { workspaceId, mailboxId, address } = await subscribed();
    await graph.deliver(address, DANA);
    const [request] = graph.changeNotifications(address);
    const response = await deliver(request ?? new Request(API_ORIGIN));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ received: true, woken: 1, recovering: 0, ignored: 0 });
    const [event, ...rest] = await wakes(workspaceId);
    expect(rest).toEqual([]);
    expect(event).toMatchObject({
      actor: "graph_webhook",
      subject: `mailbox:${mailboxId}`,
      payload: { mailboxId, provider: "microsoft", source: "push" },
    });
  });

  it("AC-F044-3 CL-SEC-03 refuses a wrong or missing clientState and an unknown subscription, waking nothing, and logs it", async () => {
    const { workspaceId, address, subscription } = await subscribed();
    logs.length = 0;
    for (const clientState of ["guessed", null]) {
      const [forged] = graph.changeNotifications(address, { clientState });
      const response = await deliver(forged ?? new Request(API_ORIGIN));
      expect(response.status).toBe(401);
      expect((await errorOf(response)).code).toBe("graph.notification_unverified");
    }
    const unknown = new Request(`${API_ORIGIN}/v1/webhooks/graph/notifications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        value: [{ subscriptionId: "unknown", clientState: subscription.clientState }],
      }),
    });
    expect((await deliver(unknown)).status).toBe(401);
    expect(await wakes(workspaceId)).toEqual([]);
    const refusals = logs.filter((log) => log.line["msg"] === "graph notifications refused");
    expect(refusals.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(logs)).not.toContain(subscription.clientState ?? "missing");
    const malformed = await call("/v1/webhooks/graph/notifications", null, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nothing: true }),
    });
    expect(malformed.status).toBe(400);
  });

  it("AC-F044-2 a missed lifecycle event wakes the sync; a removed mailbox's notification is ignored", async () => {
    const { workspaceId, subscription, archive } = await subscribed();
    const missed = graph.lifecycleNotification(subscription.id, "missed");
    const response = await deliver(missed);
    expect(await response.json()).toEqual({ received: true, woken: 1, recovering: 0, ignored: 0 });
    expect(await wakes(workspaceId)).toHaveLength(1);
    await archive();
    const again = await deliver(graph.lifecycleNotification(subscription.id, "missed"));
    expect(await again.json()).toEqual({ received: true, woken: 0, recovering: 0, ignored: 1 });
  });

  it("T-056 remembers the API's https address from the OAuth callback, for the keeper", async () => {
    await env.CACHE.delete("graph_webhooks:api_base");
    await microsoftMailbox();
    expect(await apiBaseOf({}, env.CACHE)).toBe(API_ORIGIN);
    expect(await apiBaseOf({ API_BASE_URL: "https://api.override.example/" }, env.CACHE)).toBe(
      "https://api.override.example",
    );
    await rememberApiBase(env.CACHE, "http://insecure.example/v1/mailboxes/oauth/callback");
    expect(await apiBaseOf({}, env.CACHE)).toBe(API_ORIGIN);
  });
});
