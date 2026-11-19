// T-010: the event explorer API (AC-F006-2): events of the caller's
// workspace, filters, paging and the linked timeline; refused before sign-in.
import { EVENTS_PAGE_SIZE } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../fixtures/http.ts";
import { sessionOrKeyCaller } from "../index.ts";
import {
  call,
  checked,
  inboundChain,
  previous,
  useExplorer,
  type Detail,
  type Page,
} from "./fixtures/explorer.ts";
import type { EventRecord } from "./schemas.ts";

useExplorer();

describe("GET /v1/events", () => {
  it("AC-F006-2 filters by correlation id, scoped to the caller's workspace", async () => {
    const { workspaceId, correlationId, inbound } = await inboundChain();
    const other = await inboundChain();

    const response = await call(`/v1/events?correlationId=${correlationId}`, workspaceId);
    expect(response.status).toBe(200);
    const page = await response.json<Page<EventRecord>>();
    expect(page.nextCursor).toBeNull();
    // Newest first: the dead letter's event, the follow-up, then the inbound event.
    expect(page.items.map((each) => each.type).sort()).toEqual([
      "dead_letter.created",
      "test_order.placed",
      "test_order.rejected",
    ]);
    expect(page.items.at(-1)).toMatchObject({
      id: inbound.id,
      workspaceId,
      correlationId,
      causationId: null,
      payload: inbound.payload,
    });
    expect(page.items.every((each) => each.workspaceId === workspaceId)).toBe(true);

    // Another workspace's chain is invisible, even by its correlation id.
    const foreign = await call(`/v1/events?correlationId=${other.correlationId}`, workspaceId);
    expect((await foreign.json<Page<EventRecord>>()).items).toEqual([]);
    expect(checked).toContain("events.read");
  });

  it("AC-F006-2 filters by subject id, type and time", async () => {
    const { test, workspaceId, inbound } = await inboundChain();
    const bySubject = await call(`/v1/events?subject=${inbound.id}`, workspaceId);
    expect((await bySubject.json<Page<EventRecord>>()).items.map((each) => each.type)).toEqual([
      "dead_letter.created",
      "test_order.rejected",
    ]);

    const byType = await call("/v1/events?type=test_order.rejected", workspaceId);
    expect((await byType.json<Page<EventRecord>>()).items).toMatchObject([
      { type: "test_order.rejected", causationId: inbound.id },
    ]);

    // The inbound event was recorded a second before its handlers ran.
    const handledAt = new Date(test.clock.now()).toISOString();
    const since = await call(`/v1/events?since=${handledAt}`, workspaceId);
    expect((await since.json<Page<EventRecord>>()).items).toHaveLength(2);
    const until = await call(`/v1/events?until=${handledAt}`, workspaceId);
    expect((await until.json<Page<EventRecord>>()).items).toMatchObject([{ id: inbound.id }]);
  });

  it("AC-F006-2 pages newest first with an opaque cursor, at most EVENTS_PAGE_SIZE a page", async () => {
    const { workspaceId } = await inboundChain();
    const seen: string[] = [];
    let path = "/v1/events?limit=1";
    for (;;) {
      const page = await (await call(path, workspaceId)).json<Page<EventRecord>>();
      seen.push(...page.items.map((each) => each.id));
      if (page.nextCursor === null) break;
      path = `/v1/events?limit=1&cursor=${page.nextCursor}`;
    }
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);

    const tooMany = await call(`/v1/events?limit=${String(EVENTS_PAGE_SIZE + 1)}`, workspaceId);
    expect(tooMany.status).toBe(400);
    const badCursor = await call("/v1/events?cursor=not-a-cursor", workspaceId);
    expect(badCursor.status).toBe(400);
    expect(await errorOf(badCursor)).toMatchObject({ code: "validation.invalid_input" });
  });
});

describe("GET /v1/events/{id}", () => {
  it("AC-F006-2 one inbound event reads as a linked timeline: handlers and follow-ups", async () => {
    const { workspaceId, inbound } = await inboundChain();
    const response = await call(`/v1/events/${inbound.id}`, workspaceId);
    expect(response.status).toBe(200);
    const detail = await response.json<Detail>();
    expect(detail.event).toMatchObject({ id: inbound.id, type: "test_order.placed" });
    expect(detail.handlers).toEqual([
      expect.objectContaining({ handler: "test.forwarder", status: "processed", errorCode: null }),
      expect.objectContaining({
        handler: "test.poisoned",
        status: "dead_lettered",
        errorCode: "event.malformed_message",
        attempts: 1,
      }),
    ]);
    expect(detail.followUps.map((each) => each.type).sort()).toEqual([
      "dead_letter.created",
      "test_order.rejected",
    ]);
    expect(detail.followUps.every((each) => each.causationId === inbound.id)).toBe(true);
  });

  it("AC-F006-2 answers 404 for another workspace's event and 400 for a non-event id", async () => {
    const { inbound } = await inboundChain();
    const foreign = await call(`/v1/events/${inbound.id}`, newId("ws"));
    expect(foreign.status).toBe(404);
    expect(await errorOf(foreign)).toMatchObject({ code: "resource.not_found" });
    expect((await call(`/v1/events/${newId("ws")}`, newId("ws"))).status).toBe(400);
  });
});

describe("before sign-in", () => {
  it("AC-F006-2 every explorer route needs a caller; none is open by default", async () => {
    for (const [method, path] of [
      ["GET", "/v1/events"],
      ["GET", `/v1/events/${newId("evt")}`],
      ["GET", "/v1/dead-letters"],
      ["POST", `/v1/dead-letters/${newId("evt")}:test.poisoned/replay`],
    ] as const) {
      const response = await call(path, null, { method });
      expect(response.status).toBe(401);
    }
    // The resolver T-014 installs (with T-061's API keys around it) refuses everyone without a live session.
    expect(previous.resolver).toBe(sessionOrKeyCaller);
  });
});
