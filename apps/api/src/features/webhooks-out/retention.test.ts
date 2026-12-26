// T-082: deliveries stay in the log for WEBHOOK_DELIVERY_RETENTION_DAYS and
// are then deleted, with any retry left for them, by the `webhook_retention`
// job of the every-minute Cron Trigger. Fake clock, receiver and secrets only.
import { WEBHOOK_DELIVERY_RETENTION_DAYS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { eq, webhookDeliveries, webhookEndpoints, webhookLogExpiry, webhookRetries } from "@ce/db";
import { afterEach, describe, expect, it } from "vitest";
import { added, deliveriesOf, setUp } from "./fixtures/endpoints.ts";
import {
  campaignLaunched,
  clock,
  db,
  deliver,
  quiet,
  receiver,
  send,
  useWebhooksApi,
  webhookContext,
} from "./fixtures/webhooks-api.ts";
import { purgeExpiredDeliveries } from "./retention.ts";

useWebhooksApi();

const RETENTION = WEBHOOK_DELIVERY_RETENTION_DAYS * MS_PER_DAY;

afterEach(async () => {
  // Each test's schedule is its own: no workspace is left due for the next test's run.
  const database = db();
  await database.batch([database.forInstance().delete(webhookLogExpiry)]);
});

const purge = () => purgeExpiredDeliveries(webhookContext().runtime, quiet);

async function dueAtOf(workspaceId: string) {
  const [row] = await db()
    .forInstance()
    .select(webhookLogExpiry, { where: eq(webhookLogExpiry.logWorkspaceId, workspaceId) });
  return row?.dueAt;
}

async function retriesOf(workspaceId: Id<"ws">) {
  return db()
    .forInstance()
    .select(webhookRetries, { where: eq(webhookRetries.deliveryWorkspaceId, workspaceId) });
}

async function workspaceWithEndpoint() {
  const { workspaceId, as } = await setUp();
  const { endpoint } = await added(as);
  return { workspaceId, as, endpoint };
}

describe("delivery log retention", () => {
  it(`T-082 AC-F048-1 deletes deliveries older than WEBHOOK_DELIVERY_RETENTION_DAYS (${String(WEBHOOK_DELIVERY_RETENTION_DAYS)}) with their retries, and keeps newer ones`, async () => {
    const { workspaceId, as, endpoint } = await workspaceWithEndpoint();
    const start = clock.now();
    receiver.answer(500);
    await deliver(campaignLaunched(workspaceId));
    const [old] = await deliveriesOf(as, endpoint.id);
    expect(old).toMatchObject({ status: "retrying" });
    expect(await retriesOf(workspaceId)).toHaveLength(1);
    expect(await dueAtOf(workspaceId)).toBe(start + RETENTION);

    clock.advance(10 * MS_PER_DAY);
    // As if the endpoint had answered since: the next delivery is tried at once (CR-139).
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(webhookEndpoints, { failingSince: null }, eq(webhookEndpoints.id, endpoint.id)),
    ]);
    receiver.answer(200);
    await deliver(campaignLaunched(workspaceId));
    const newer = (await deliveriesOf(as, endpoint.id)).find((each) => each.id !== old?.id);
    expect(await dueAtOf(workspaceId)).toBe(start + RETENTION);

    clock.set(start + RETENTION - 1);
    expect(await purge()).toEqual({ workspaces: 0, deleted: 0 });
    expect(await deliveriesOf(as, endpoint.id)).toHaveLength(2);

    clock.advance(1);
    expect(await purge()).toEqual({ workspaces: 1, deleted: 1 });
    expect((await deliveriesOf(as, endpoint.id)).map((each) => each.id)).toEqual([newer?.id]);
    expect(await retriesOf(workspaceId)).toEqual([]);
    expect(await dueAtOf(workspaceId)).toBe(start + 10 * MS_PER_DAY + RETENTION);

    clock.set(start + 10 * MS_PER_DAY + RETENTION);
    expect(await purge()).toEqual({ workspaces: 1, deleted: 1 });
    expect(await deliveriesOf(as, endpoint.id)).toEqual([]);
    // With none left, the workspace is looked at again one retention period on.
    expect(await dueAtOf(workspaceId)).toBe(clock.now() + RETENTION);
  });

  it("T-082 other workspaces' deliveries are kept until their own time", async () => {
    const first = await workspaceWithEndpoint();
    const start = clock.now();
    await deliver(campaignLaunched(first.workspaceId));
    clock.advance(5 * MS_PER_DAY);
    const second = await workspaceWithEndpoint();
    await deliver(campaignLaunched(second.workspaceId));

    clock.set(start + RETENTION);
    expect(await purge()).toEqual({ workspaces: 1, deleted: 1 });
    expect(await deliveriesOf(first.as, first.endpoint.id)).toEqual([]);
    expect(await deliveriesOf(second.as, second.endpoint.id)).toHaveLength(1);
    expect(await dueAtOf(second.workspaceId)).toBe(start + 5 * MS_PER_DAY + RETENTION);
  });

  it("T-082 AC-F048-2 a replay is kept for its own time, and a deleted delivery can no longer be replayed", async () => {
    const { workspaceId, as, endpoint } = await workspaceWithEndpoint();
    const start = clock.now();
    await deliver(campaignLaunched(workspaceId));
    const [original] = await deliveriesOf(as, endpoint.id);
    const replayPath = (id: string) =>
      `/v1/webhook-endpoints/${endpoint.id}/deliveries/${id}/replay`;
    clock.advance(20 * MS_PER_DAY);
    expect((await send("POST", replayPath(original?.id ?? ""), as)).status).toBe(200);

    clock.set(start + RETENTION);
    expect(await purge()).toEqual({ workspaces: 1, deleted: 1 });
    const log = await deliveriesOf(as, endpoint.id);
    expect(log.map((each) => each.replayOf)).toEqual([original?.id]);
    expect(await dueAtOf(workspaceId)).toBe(start + 20 * MS_PER_DAY + RETENTION);

    const gone = await send("POST", replayPath(original?.id ?? ""), as);
    expect(gone.status).toBe(404);
    expect(await gone.json()).toMatchObject({ error: { code: "webhook.not_found" } });
  });

  it("T-082 one workspace that cannot be purged does not stop the others", async () => {
    const { workspaceId, as, endpoint } = await workspaceWithEndpoint();
    const start = clock.now();
    await deliver(campaignLaunched(workspaceId));
    const database = db();
    // A schedule entry that names no workspace fails, and is tried again at the next run.
    await database.batch([
      database
        .forInstance()
        .insert(webhookLogExpiry, { logWorkspaceId: "not-a-workspace", dueAt: start }),
    ]);

    clock.set(start + RETENTION);
    expect(await purge()).toEqual({ workspaces: 2, deleted: 1 });
    expect(await deliveriesOf(as, endpoint.id)).toEqual([]);
    expect(await dueAtOf("not-a-workspace")).toBe(start);
    const left = await database
      .forWorkspace(workspaceId)
      .select(webhookDeliveries, { where: eq(webhookDeliveries.endpointId, endpoint.id) });
    expect(left).toEqual([]);
  });
});
