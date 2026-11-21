// T-009: emit with a state change, dispatch after commit (AC-F005-1), and the
// catalog check before commit (AC-F005-5), on local D1.
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { eq, outboxEvents, settings } from "@ce/db";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "./fixtures/database.ts";
import { orderPlaced, testRuntime } from "./fixtures/runtime.ts";
import { commitAndDispatch } from "./publish.ts";

beforeAll(() => migrate(env.DB));

const quiet = createLogger({ correlationId: "cor_test", sink: () => undefined });

describe("dispatch after commit", () => {
  it("AC-F005-1 sends a committed event to its topic queue and marks its outbox row sent", async () => {
    const { runtime, queues, clock } = testRuntime();
    const event = orderPlaced();
    const scoped = runtime.db.forWorkspace(event.workspaceId ?? "");
    const uow = scoped
      .unitOfWork()
      .add(scoped.insert(settings, { section: "orders", value: { open: true } }));
    await commitAndDispatch(runtime, uow, [event], quiet);

    expect(queues.sent.mail.map((each) => each.id)).toEqual([event.id]);
    expect(queues.sent.mail[0]).toMatchObject({
      type: "test_order.placed",
      correlationId: event.correlationId,
      payload: event.payload,
    });
    const [row] = await scoped.select(outboxEvents, { where: eq(outboxEvents.id, event.id) });
    expect(row?.dispatchedAt).toBe(clock.now());
  });

  it("AC-F005-1 keeps the committed row unsent when the queue refuses, for the sweeper", async () => {
    const { runtime, queues, logs } = testRuntime();
    const event = orderPlaced();
    const scoped = runtime.db.forWorkspace(event.workspaceId ?? "");
    queues.failing = true;
    const logger = createLogger({
      correlationId: event.correlationId,
      sink: (_level, line) => logs.push(line),
    });
    await commitAndDispatch(runtime, scoped.unitOfWork(), [event], logger);

    const [row] = await scoped.select(outboxEvents, { where: eq(outboxEvents.id, event.id) });
    expect(row).toMatchObject({ id: event.id, dispatchedAt: null });
    expect(logs.join("\n")).toMatch(/events left for the outbox sweeper/);
    expect(logs.join("\n")).toMatch(/dependency\.unavailable/);
  });

  it("AC-F005-5 an unregistered type or a payload that fails its schema throws before commit", async () => {
    const { runtime, queues } = testRuntime();
    const workspaceId = newId("ws");
    const scoped = runtime.db.forWorkspace(workspaceId);
    const good = orderPlaced(workspaceId);
    const unregistered = { ...good, id: newId("evt"), type: "test_order.vanished" };
    const invalid = { ...good, id: newId("evt"), payload: { orderId: "not-an-id" } };
    for (const bad of [unregistered, invalid]) {
      const uow = scoped
        .unitOfWork()
        .add(scoped.insert(settings, { section: `s_${bad.id}`, value: {} }));
      await expect(commitAndDispatch(runtime, uow, [good, bad], quiet)).rejects.toMatchObject({
        kind: "permanent",
      });
    }
    expect(await scoped.select(outboxEvents)).toEqual([]);
    expect(await scoped.select(settings)).toEqual([]);
    expect(queues.all()).toEqual([]);
  });

  it("CL-EVENT-04 sends the envelope with its correlation and causation ids, ids only", async () => {
    const { runtime, queues } = testRuntime();
    const cause = newId("evt");
    const event = { ...orderPlaced(null), causationId: cause, actor: newId("usr") };
    await commitAndDispatch(runtime, runtime.db.forInstance().unitOfWork(), [event], quiet);
    const [sent] = queues.sent.mail;
    expect(sent).toEqual({
      id: event.id,
      type: "test_order.placed",
      version: 1,
      occurredAt: event.occurredAt,
      workspaceId: null,
      subject: null,
      actor: event.actor,
      correlationId: event.correlationId,
      causationId: cause,
      payload: event.payload,
    });
  });
});
