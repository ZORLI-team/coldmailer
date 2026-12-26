// T-061: outgoing webhook deliveries (F-048) against a fake receiver:
// signed deliveries, which endpoints get which events, and retries for
// WEBHOOK_OUT_MAX_HOURS. Fake hosts and secrets only.
import { RETRY_DELAYS_SECONDS, WEBHOOK_OUT_MAX_HOURS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { resourceScopes, webhookRetries } from "@ce/db";
import { describe, expect, it } from "vitest";
import { added, deliveriesOf, headerOf, HOOK, setUp } from "./fixtures/endpoints.ts";
import {
  campaignLaunched,
  clock,
  db,
  deliver,
  queues,
  receiver,
  send,
  trackingClassified,
  triageCompleted,
  useWebhooksApi,
  webhookContext,
} from "./fixtures/webhooks-api.ts";
import { retryWebhookDeliveries } from "./retries.ts";
import { signatureOf, WEBHOOK_HEADERS } from "./signing.ts";

useWebhooksApi();

describe("deliveries", () => {
  it("AC-F048-1 each delivery carries the event id and an HMAC-SHA256 signature over timestamp and body", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint, secret } = await added(as);
    const event = campaignLaunched(workspaceId);
    expect(await deliver(event)).toMatchObject({ kind: "processed" });
    expect(receiver.received).toHaveLength(1);
    const [request] = receiver.received;
    expect(request?.url).toBe(HOOK);
    expect(headerOf(0, WEBHOOK_HEADERS.eventId)).toBe(event.id);
    expect(headerOf(0, WEBHOOK_HEADERS.eventType)).toBe("campaign.launched");
    const timestamp = Number(headerOf(0, WEBHOOK_HEADERS.timestamp));
    expect(timestamp).toBe(Math.floor(clock.now() / 1000));
    const body = request?.body ?? "";
    expect(headerOf(0, WEBHOOK_HEADERS.signature)).toBe(
      `v1=${await signatureOf(secret, timestamp, body)}`,
    );
    expect(JSON.parse(body)).toEqual({
      id: event.id,
      type: "campaign.launched",
      version: 1,
      occurredAt: new Date(event.occurredAt).toISOString(),
      workspaceId,
      subject: event.subject,
      payload: event.payload,
    });
    const [delivery] = await deliveriesOf(as, endpoint.id);
    expect(delivery).toMatchObject({
      eventId: event.id,
      status: "delivered",
      attempts: 1,
      responseStatus: 200,
    });
    const delivered = queues
      .all()
      .filter((each) => each.type === "webhook.delivered" && each.workspaceId === workspaceId);
    expect(delivered.map((each) => each.payload)).toEqual([
      {
        deliveryId: delivery?.id,
        endpointId: endpoint.id,
        eventId: event.id,
        attempts: 1,
        responseStatus: 200,
        replay: false,
      },
    ]);
  });

  it("AC-F048-1 only endpoints that take the type get it, and a redelivered event is posted once", async () => {
    const { workspaceId, as } = await setUp();
    await added(as, ["message.sent"]);
    const event = campaignLaunched(workspaceId);
    await deliver(event);
    expect(receiver.received).toHaveLength(0);
    await added(as, ["campaign.launched"]);
    const again = campaignLaunched(workspaceId);
    await deliver(again);
    expect(await deliver(again, 2)).toMatchObject({ kind: "skipped" });
    expect(receiver.received).toHaveLength(1);
  });

  it("AC-F048-1 CR-088 tracking.classified is delivered only for the label A person", async () => {
    const { workspaceId, as } = await setUp();
    await added(as, ["tracking.classified"]);
    await deliver(trackingClassified(workspaceId, "machine"));
    await deliver(trackingClassified(workspaceId, "likely_person"));
    expect(receiver.received).toHaveLength(0);
    await deliver(trackingClassified(workspaceId, "person"));
    expect(receiver.received).toHaveLength(1);
  });

  it("AC-F013-4 CR-139 a triage outcome from a private mailbox never reaches the workspace's endpoints", async () => {
    const { workspaceId, as } = await setUp();
    await added(as, ["triage.completed"]);
    const [shared, personal] = [newId("mbx"), newId("mbx")];
    const database = db();
    await database.batch([
      database.forWorkspace(workspaceId).insert(resourceScopes, [
        { resourceType: "mailbox", resourceId: shared, ownerId: "usr_owner", scope: "shared" },
        { resourceType: "mailbox", resourceId: personal, ownerId: "usr_owner", scope: "personal" },
      ]),
    ]);
    await deliver(triageCompleted(workspaceId, personal));
    expect(receiver.received).toHaveLength(0);
    await deliver(triageCompleted(workspaceId, shared));
    expect(receiver.received).toHaveLength(1);
  });

  it(`AC-F048-1 a failed delivery is retried on the schedule for up to WEBHOOK_OUT_MAX_HOURS (${String(WEBHOOK_OUT_MAX_HOURS)}h), then fails`, async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint } = await added(as);
    const start = clock.now();
    receiver.answer(500);
    await deliver(campaignLaunched(workspaceId));
    let [delivery] = await deliveriesOf(as, endpoint.id);
    expect(delivery).toMatchObject({
      status: "retrying",
      attempts: 1,
      responseStatus: 500,
      error: "http_500",
    });
    expect(delivery?.nextAttemptAt).toBe(start + (RETRY_DELAYS_SECONDS[0] ?? 0) * 1000);

    const context = webhookContext();
    expect(await retryWebhookDeliveries(context)).toBe(0);
    clock.advance((RETRY_DELAYS_SECONDS[0] ?? 0) * 1000);
    receiver.answer("unreachable");
    await retryWebhookDeliveries(context);
    [delivery] = await deliveriesOf(as, endpoint.id);
    expect(delivery).toMatchObject({
      status: "retrying",
      attempts: 2,
      responseStatus: null,
      error: "unreachable",
    });

    // Every attempt fails until the time runs out.
    let attempts = 2;
    while (clock.now() < start + WEBHOOK_OUT_MAX_HOURS * MS_PER_HOUR) {
      const due = (await db().forInstance().select(webhookRetries)).find(
        (row) => row.deliveryId === delivery?.id,
      );
      if (due === undefined) break;
      clock.set(due.dueAt);
      receiver.answer(503);
      await retryWebhookDeliveries(context);
      attempts += 1;
    }
    [delivery] = await deliveriesOf(as, endpoint.id);
    expect(delivery).toMatchObject({
      status: "failed",
      attempts,
      error: "http_503",
      nextAttemptAt: null,
    });
    expect(clock.now() - start).toBeLessThanOrEqual(WEBHOOK_OUT_MAX_HOURS * MS_PER_HOUR);
    expect(clock.now() - start).toBeGreaterThan((WEBHOOK_OUT_MAX_HOURS - 3) * MS_PER_HOUR);
    const failed = queues
      .all()
      .filter((each) => each.type === "webhook.failed" && each.workspaceId === workspaceId);
    expect(failed.map((each) => each.payload)).toEqual([
      expect.objectContaining({
        deliveryId: delivery?.id,
        attempts,
        reason: "gave_up",
        error: "http_503",
      }),
    ]);
  });

  it("AC-F048-1 a retry that succeeds is delivered; a turned-off endpoint's retries fail", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint } = await added(as);
    const context = webhookContext();
    receiver.answer(429);
    await deliver(campaignLaunched(workspaceId));
    clock.advance((RETRY_DELAYS_SECONDS[0] ?? 0) * 1000);
    receiver.answer(204);
    await retryWebhookDeliveries(context);
    const [first] = await deliveriesOf(as, endpoint.id);
    expect(first).toMatchObject({ status: "delivered", attempts: 2, responseStatus: 204 });

    receiver.answer(500);
    await deliver(campaignLaunched(workspaceId));
    await send("PATCH", `/v1/webhook-endpoints/${endpoint.id}`, as, { enabled: false });
    clock.advance((RETRY_DELAYS_SECONDS[0] ?? 0) * 1000);
    const sent = receiver.received.length;
    await retryWebhookDeliveries(context);
    expect(receiver.received).toHaveLength(sent);
    const [latest] = await deliveriesOf(as, endpoint.id);
    expect(latest).toMatchObject({ status: "failed", error: "endpoint_disabled" });
  });

  it("CR-139 two retry runs at once post a due delivery once", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint } = await added(as);
    receiver.answer(500);
    await deliver(campaignLaunched(workspaceId));
    clock.advance((RETRY_DELAYS_SECONDS[0] ?? 0) * 1000);
    receiver.answer(204);
    const sent = receiver.received.length;
    await Promise.all([
      retryWebhookDeliveries(webhookContext()),
      retryWebhookDeliveries(webhookContext()),
    ]);
    expect(receiver.received).toHaveLength(sent + 1);
    const [delivery] = await deliveriesOf(as, endpoint.id);
    expect(delivery).toMatchObject({ status: "delivered", attempts: 2 });
  });
});
