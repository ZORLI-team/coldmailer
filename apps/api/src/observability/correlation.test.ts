// T-010: correlation ids on queue messages, cron jobs and outgoing calls
// (AC-F006-1); requests are covered by src/http/middleware/middleware.test.ts.
import { OUTBOX_SWEEP_SECONDS } from "@ce/core/constants";
import { isId, newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { cronEvery, runCron } from "../cron/index.ts";
import { migrate } from "../events/fixtures/database.ts";
import { deliver } from "../events/fixtures/messages.ts";
import { orderPlaced } from "../events/fixtures/runtime.ts";
import { createHandlerRegistry } from "../events/registry.ts";
import { CORRELATION_HEADER } from "../http/middleware/correlation.ts";
import { observedRuntime } from "./fixtures/runtime.ts";
import { correlatedFetch } from "./outgoing.ts";

beforeAll(() => migrate(env.DB));

describe("correlation ids", () => {
  it("AC-F006-1 a queue message keeps its event's correlation id in logs and follow-ups", async () => {
    const handlers = createHandlerRegistry().on("test_order.placed", {
      name: "test.forwarder",
      handle(event, context) {
        context.logger.info("forwarding");
        context.emit(
          context.followUp("test_order.rejected", {
            payload: { orderId: event.payload["orderId"], reason: "forwarded" },
          }),
        );
      },
    });
    const test = observedRuntime(handlers);
    const correlationId = newId("cor");
    const event = orderPlaced(newId("ws"), correlationId);
    await deliver(test.runtime, event);

    expect(test.logs.length).toBeGreaterThan(0);
    expect(test.logs.every((line) => line["correlationId"] === correlationId)).toBe(true);
    expect(test.queues.sent.send).toMatchObject([
      { type: "test_order.rejected", correlationId, causationId: event.id },
    ]);
  });

  it("AC-F006-1 a cron run is an entry point: it starts a new correlation id, events keep theirs", async () => {
    const test = observedRuntime();
    const event = orderPlaced();
    await test.runtime.db
      .forWorkspace(event.workspaceId ?? newId("ws"))
      .unitOfWork()
      .emit(event)
      .commit();
    test.clock.advance(OUTBOX_SWEEP_SECONDS * 1000);
    await runCron(test.runtime, cronEvery(OUTBOX_SWEEP_SECONDS));
    await runCron(test.runtime, cronEvery(OUTBOX_SWEEP_SECONDS));

    const sweep = test.logs.find((line) => line["msg"] === "outbox sweep sent unsent events");
    expect(isId(sweep?.["correlationId"], "cor")).toBe(true);
    expect(sweep?.["correlationId"]).not.toBe(event.correlationId);
    expect(test.queues.sent.mail.find((each) => each.id === event.id)?.correlationId).toBe(
      event.correlationId,
    );
  });

  it("AC-F006-1 an outgoing call carries the correlation id, unless the caller set one", async () => {
    const seen: Request[] = [];
    const recording = (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Request(input, init));
      return Promise.resolve(new Response(null, { status: 204 }));
    };
    const correlationId = newId("cor");
    const traced = correlatedFetch(correlationId, recording);

    await traced("https://mail.example.com/send", { method: "POST", body: "{}" });
    await traced(new Request("https://mail.example.com/x", { headers: { "X-Other": "1" } }));
    await traced("https://mail.example.com/y", { headers: { [CORRELATION_HEADER]: "cor_given" } });

    expect(seen.map((request) => request.headers.get(CORRELATION_HEADER))).toEqual([
      correlationId,
      correlationId,
      "cor_given",
    ]);
    expect(seen[0]?.method).toBe("POST");
    expect(seen[1]?.headers.get("X-Other")).toBe("1");
  });
});
