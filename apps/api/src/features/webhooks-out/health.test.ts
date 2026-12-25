// CR-139: an endpoint that keeps failing. Its new deliveries wait for the
// retry job instead of holding up the shared event queue; it is turned off
// after failing for WEBHOOK_OUT_MAX_HOURS, and turning it on starts afresh.
// A retry whose delivery cannot be read is kept, not dropped. Fake hosts.
import { RETRY_DELAYS_SECONDS, WEBHOOK_OUT_MAX_HOURS } from "@ce/core/constants";
import { MS_PER_HOUR } from "@ce/core/time";
import { webhookDeliveries, webhookRetries, type Database } from "@ce/db";
import { describe, expect, it } from "vitest";
import { added, deliveriesOf, endpointOf, setUp } from "./fixtures/endpoints.ts";
import {
  campaignLaunched,
  clock,
  db,
  deliver,
  receiver,
  send,
  useWebhooksApi,
  webhookContext,
} from "./fixtures/webhooks-api.ts";
import { retryWebhookDeliveries } from "./retries.ts";

useWebhooksApi();

const FIRST_RETRY_MS = (RETRY_DELAYS_SECONDS[0] ?? 0) * 1000;

describe("an endpoint that keeps failing", () => {
  it("CR-139 its new deliveries wait for the retry job; a success clears it", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint } = await added(as);
    receiver.answer(500);
    const failedAt = clock.now();
    await deliver(campaignLaunched(workspaceId));
    expect((await endpointOf(as, endpoint.id))?.failingSince).toBe(failedAt);

    const posted = receiver.received.length;
    await deliver(campaignLaunched(workspaceId));
    expect(receiver.received).toHaveLength(posted);
    const [queued] = await deliveriesOf(as, endpoint.id);
    expect(queued).toMatchObject({ status: "retrying", attempts: 0, nextAttemptAt: failedAt });

    clock.advance(FIRST_RETRY_MS);
    await retryWebhookDeliveries(webhookContext());
    expect((await deliveriesOf(as, endpoint.id)).map((each) => each.status)).toEqual([
      "delivered",
      "delivered",
    ]);
    expect((await endpointOf(as, endpoint.id))?.failingSince).toBeNull();
  });

  it("CR-139 is turned off after failing for WEBHOOK_OUT_MAX_HOURS; turning it on starts afresh", async () => {
    const { workspaceId, as } = await setUp();
    const { endpoint } = await added(as);
    receiver.answer(500);
    await deliver(campaignLaunched(workspaceId));
    const context = webhookContext();
    clock.advance(WEBHOOK_OUT_MAX_HOURS * MS_PER_HOUR);
    for (let run = 0; run < RETRY_DELAYS_SECONDS.length + 2; run += 1) {
      receiver.answer(503);
      await retryWebhookDeliveries(context);
      clock.advance(MS_PER_HOUR);
    }
    expect(await endpointOf(as, endpoint.id)).toMatchObject({
      enabled: false,
      disabledReason: "failing",
    });
    const on = await send("PATCH", `/v1/webhook-endpoints/${endpoint.id}`, as, { enabled: true });
    expect(on.status).toBe(200);
    expect(await endpointOf(as, endpoint.id)).toMatchObject({
      enabled: true,
      disabledReason: null,
      failingSince: null,
    });
  });

  it("CR-139 a retry whose delivery cannot be read is kept for a later run", async () => {
    const { workspaceId } = await setUp();
    const database = db();
    await database.batch([
      database.forInstance().insert(webhookRetries, {
        deliveryId: "dlv_unreadable",
        deliveryWorkspaceId: workspaceId,
        dueAt: clock.now(),
      }),
    ]);
    const context = webhookContext();
    // D1 refuses the delivery's read, as it does while it is unavailable.
    const unavailable = unreadable(context.runtime.db, webhookDeliveries);
    await retryWebhookDeliveries({ ...context, runtime: { ...context.runtime, db: unavailable } });
    const kept = (await database.forInstance().select(webhookRetries)).filter(
      (row) => row.deliveryId === "dlv_unreadable",
    );
    expect(kept).toHaveLength(1);
  });
});

/** The database, except that reading `table` in a workspace throws. */
function unreadable(database: Database, table: unknown): Database {
  return {
    ...database,
    forWorkspace(workspaceId) {
      const repository = database.forWorkspace(workspaceId);
      return new Proxy(repository, {
        get(target, key) {
          if (key !== "select") return Reflect.get(target, key, target) as unknown;
          return (selected: unknown, ...rest: unknown[]) => {
            if (selected === table) throw new Error("D1 unavailable");
            const select: unknown = Reflect.get(target, "select", target);
            if (typeof select !== "function") throw new Error("no select");
            const answer: unknown = Reflect.apply(select, target, [selected, ...rest]);
            return answer;
          };
        },
      });
    },
  };
}
