// T-061: outgoing webhooks (F-048) against a fake receiver: endpoints and
// their signing secrets, the delivery log, replay and test deliveries.
// Fake hosts and secrets only.
import { WEBHOOK_ENDPOINTS_MAX } from "@ce/core/constants";
import { apiKeys, auditLog, webhookDeliveries } from "@ce/db";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { WEBHOOK_EVENT_TYPES } from "./catalog.ts";
import {
  added,
  deliveriesOf,
  headerOf,
  HOOK,
  setUp,
  type DeliveryJson,
} from "./fixtures/endpoints.ts";
import {
  call,
  campaignLaunched,
  checked,
  clock,
  db,
  deliver,
  receiver,
  send,
  useWebhooksApi,
} from "./fixtures/webhooks-api.ts";
import { signatureOf, WEBHOOK_HEADERS } from "./signing.ts";

useWebhooksApi();

describe("webhook endpoints", () => {
  it("AC-F048-1 adding an endpoint answers its signing secret once and keeps it only in the vault", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint, secret } = await added(as, ["triage.completed", "campaign.launched"]);
    expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(endpoint).toMatchObject({
      url: HOOK,
      events: ["campaign.launched", "triage.completed"],
      enabled: true,
      secretLast4: secret.slice(-4),
    });
    expect(checked).toContain("settings.update");
    const list = await call("/v1/webhook-endpoints", as);
    const text = await list.text();
    expect(text).not.toContain(secret);
    expect(JSON.parse(text)).toMatchObject({
      items: [{ id: endpoint.id }],
      max: WEBHOOK_ENDPOINTS_MAX,
      events: [...WEBHOOK_EVENT_TYPES],
    });
    const audit = await db().forWorkspace(workspaceId).select(auditLog);
    expect(JSON.stringify(audit)).not.toContain(secret);
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining(["secret.stored", "webhook.added"]),
    );
  });

  it("T-061 an endpoint must be https with a hostname, take offered events, and needs a recent sign-in", async () => {
    const { as } = await setUp();
    for (const url of [
      "http://hooks.example.com/x",
      "https://10.0.0.1/x",
      "https://user:pw@hooks.example.com",
      "nope",
    ]) {
      const response = await send("POST", "/v1/webhook-endpoints", as, {
        url,
        events: ["message.sent"],
      });
      expect(response.status).toBe(400);
      expect(await errorOf(response)).toMatchObject({ code: "webhook.invalid_url" });
    }
    const unknown = await send("POST", "/v1/webhook-endpoints", as, {
      url: HOOK,
      events: ["webhook.delivered"],
    });
    expect(await errorOf(unknown)).toMatchObject({ code: "webhook.unknown_event" });
    const stale = await send(
      "POST",
      "/v1/webhook-endpoints",
      { ...as, stale: true },
      { url: HOOK, events: ["message.sent"] },
    );
    expect(stale.status).toBe(403);
    const local = await send("POST", "/v1/webhook-endpoints", as, {
      url: "http://127.0.0.1:9999/hook",
      events: ["message.sent"],
    });
    expect(local.status).toBe(201);
    const denied = await call("/v1/webhook-endpoints", { ...as, deny: "settings.update" });
    expect(denied.status).toBe(403);
  });

  it("T-061 an endpoint can be changed, turned off and removed with its deliveries", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint } = await added(as);
    const changed = await send("PATCH", `/v1/webhook-endpoints/${endpoint.id}`, as, {
      events: ["message.sent"],
      enabled: false,
    });
    expect(await changed.json()).toMatchObject({
      endpoint: { events: ["message.sent"], enabled: false },
    });
    const test = await send("POST", `/v1/webhook-endpoints/${endpoint.id}/test`, as);
    expect(await errorOf(test)).toMatchObject({ code: "webhook.endpoint_disabled" });
    await send("PATCH", `/v1/webhook-endpoints/${endpoint.id}`, as, { enabled: true });
    expect((await send("POST", `/v1/webhook-endpoints/${endpoint.id}/test`, as)).status).toBe(200);
    const removed = await send("DELETE", `/v1/webhook-endpoints/${endpoint.id}`, as);
    expect(await removed.json()).toEqual({ removed: endpoint.id });
    expect(await db().forWorkspace(workspaceId).select(webhookDeliveries)).toEqual([]);
    const gone = await call(`/v1/webhook-endpoints/${endpoint.id}/deliveries`, as);
    expect(gone.status).toBe(404);
  });
});

describe("the delivery log", () => {
  it("AC-F048-2 admins see an endpoint's deliveries, newest first, and replay any one with the same event id", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint, secret } = await added(as);
    receiver.answer(500);
    const event = campaignLaunched(workspaceId);
    await deliver(event);
    const [failed] = await deliveriesOf(as, endpoint.id);
    clock.advance(1000);
    const replay = await send(
      "POST",
      `/v1/webhook-endpoints/${endpoint.id}/deliveries/${failed?.id ?? ""}/replay`,
      as,
    );
    expect(replay.status).toBe(200);
    const { delivery } = await replay.json<{ delivery: DeliveryJson }>();
    expect(delivery).toMatchObject({
      eventId: event.id,
      status: "delivered",
      replayOf: failed?.id,
      attempts: 1,
    });
    expect(
      receiver.received.map((each) => each.headers[WEBHOOK_HEADERS.eventId.toLowerCase()]),
    ).toEqual([event.id, event.id]);
    const [first, second] = receiver.received;
    expect(second?.body).toBe(first?.body);
    const timestamp = Number(headerOf(1, WEBHOOK_HEADERS.timestamp));
    expect(headerOf(1, WEBHOOK_HEADERS.signature)).toBe(
      `v1=${await signatureOf(secret, timestamp, second?.body ?? "")}`,
    );
    // A delivered one can be replayed too.
    const again = await send(
      "POST",
      `/v1/webhook-endpoints/${endpoint.id}/deliveries/${delivery.id}/replay`,
      as,
    );
    expect(await again.json()).toMatchObject({
      delivery: { replayOf: failed?.id, eventId: event.id },
    });
    const log = await deliveriesOf(as, endpoint.id);
    expect(log.map((each) => each.replayOf)).toEqual([failed?.id, failed?.id, null]);
    const audit = await db().forWorkspace(workspaceId).select(auditLog);
    expect(audit.filter((row) => row.action === "webhook.replayed")).toHaveLength(2);
    expect(checked.filter((permission) => permission === "settings.update").length).toBeGreaterThan(
      0,
    );
  });

  it("AC-F048-2 a test delivery is signed and logged; others' deliveries and members without the permission get nothing", async () => {
    const { as } = await setUp();
    const { endpoint } = await added(as);
    const tested = await send("POST", `/v1/webhook-endpoints/${endpoint.id}/test`, as);
    const { delivery } = await tested.json<{ delivery: DeliveryJson }>();
    expect(delivery).toMatchObject({ eventType: "webhook.test", status: "delivered" });
    expect(JSON.parse(receiver.received[0]?.body ?? "{}")).toMatchObject({
      type: "webhook.test",
      payload: { endpointId: endpoint.id },
    });
    const other = await setUp();
    const foreign = await call(`/v1/webhook-endpoints/${endpoint.id}/deliveries`, other.as);
    expect(foreign.status).toBe(404);
    const replay = await send(
      "POST",
      `/v1/webhook-endpoints/${endpoint.id}/deliveries/${delivery.id}/replay`,
      other.as,
    );
    expect(replay.status).toBe(404);
    const denied = await send(
      "POST",
      `/v1/webhook-endpoints/${endpoint.id}/deliveries/${delivery.id}/replay`,
      {
        ...as,
        deny: "settings.update",
      },
    );
    expect(denied.status).toBe(403);
    expect(await db().forWorkspace(other.workspaceId).select(apiKeys)).toEqual([]);
  });
});
