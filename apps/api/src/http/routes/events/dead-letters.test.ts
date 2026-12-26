// T-010: the dead-letter API (AC-F006-2): the caller's workspace's dead
// letters, paging, and replay with the request's correlation id.
import { newId } from "@ce/core/ids";
import { auditLog, deadLetters, eq, outboxEvents } from "@ce/db";
import { describe, expect, it } from "vitest";
import { deliver } from "../../../events/fixtures/messages.ts";
import { orderPlaced } from "../../../events/fixtures/runtime.ts";
import { errorOf } from "../../fixtures/http.ts";
import { CORRELATION_HEADER } from "../../middleware/correlation.ts";
import { call, checked, inboundChain, USER, useExplorer, type Page } from "./fixtures/explorer.ts";
import type { DeadLetterRecord } from "./schemas.ts";

useExplorer();

describe("/v1/dead-letters", () => {
  it("AC-F006-2 lists the workspace's unresolved dead letters, and replays one", async () => {
    const { test, workspaceId, inbound } = await inboundChain();
    await inboundChain();

    const listed = await (
      await call("/v1/dead-letters", workspaceId)
    ).json<Page<DeadLetterRecord>>();
    expect(listed).toEqual({
      items: [
        expect.objectContaining({
          id: `${inbound.id}:test.poisoned`,
          eventId: inbound.id,
          handler: "test.poisoned",
          eventType: "test_order.placed",
          errorCode: "event.malformed_message",
          attempts: 1,
          replayedAt: null,
          correlationId: inbound.correlationId,
          replayable: true,
        }),
      ],
      next: null,
      nextCursor: null,
    });

    const correlationId = newId("cor");
    const replay = await call(`/v1/dead-letters/${inbound.id}:test.poisoned/replay`, workspaceId, {
      method: "POST",
      headers: { [CORRELATION_HEADER]: correlationId },
    });
    expect(replay.status).toBe(202);
    expect((await replay.json<{ deadLetter: DeadLetterRecord }>()).deadLetter).toMatchObject({
      id: `${inbound.id}:test.poisoned`,
      replayable: false,
    });
    expect(checked).toContain("dead_letters.replay");
    const scoped = test.runtime.db.forWorkspace(workspaceId);
    const [letter] = await scoped.select(deadLetters, {
      where: eq(deadLetters.eventId, inbound.id),
    });
    expect(letter?.replayedAt).not.toBeNull();
    const [replayed] = await scoped.select(outboxEvents, {
      where: eq(outboxEvents.type, "dead_letter.replayed"),
    });
    expect(replayed).toMatchObject({ correlationId, actor: USER, subject: inbound.id });

    const unresolved = await call("/v1/dead-letters", workspaceId);
    expect((await unresolved.json<Page<DeadLetterRecord>>()).items).toEqual([]);
    const replayedList = await call("/v1/dead-letters?status=replayed", workspaceId);
    expect((await replayedList.json<Page<DeadLetterRecord>>()).items).toHaveLength(1);

    const again = await call(`/v1/dead-letters/${inbound.id}:test.poisoned/replay`, workspaceId, {
      method: "POST",
    });
    expect(again.status).toBe(409);
    expect(await errorOf(again)).toMatchObject({ code: "dead_letter.already_replayed" });
  });

  it("AC-F006-2 refuses to replay another workspace's dead letter, or a malformed id", async () => {
    const { inbound } = await inboundChain();
    const foreign = await call(`/v1/dead-letters/${inbound.id}:test.poisoned/replay`, newId("ws"), {
      method: "POST",
    });
    expect(foreign.status).toBe(404);
    for (const id of [inbound.id, `${inbound.id}:Bad Name`, `ws_x:test.poisoned`]) {
      const response = await call(
        `/v1/dead-letters/${encodeURIComponent(id)}/replay`,
        newId("ws"),
        {
          method: "POST",
        },
      );
      expect(response.status).toBe(400);
    }
  });

  it("AC-F006-2 pages dead letters with a cursor", async () => {
    const { workspaceId, test } = await inboundChain();
    for (let index = 0; index < 2; index += 1) {
      await deliver(test.runtime, orderPlaced(workspaceId));
      test.clock.advance(1);
    }
    const first = await (
      await call("/v1/dead-letters?limit=2&status=all", workspaceId)
    ).json<Page<DeadLetterRecord>>();
    expect(first.items).toHaveLength(2);
    expect(first.next).not.toBeNull();
    const second = await (
      await call(`/v1/dead-letters?limit=2&status=all&before=${first.next ?? ""}`, workspaceId)
    ).json<Page<DeadLetterRecord>>();
    expect(second).toMatchObject({ next: null });
    expect(second.items).toHaveLength(1);
    const ids = [...first.items, ...second.items].map((each) => each.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("CR-223 dismisses one nobody will send again, keeping what failed in the audit log", async () => {
    const { test, workspaceId, inbound } = await inboundChain();
    const path = `/v1/dead-letters/${inbound.id}:test.poisoned`;
    const stranger = await call(path, newId("ws"), { method: "DELETE" });
    expect(stranger.status).toBe(404);
    expect((await call(path, workspaceId, { method: "DELETE" })).status).toBe(204);
    expect(checked).toContain("dead_letters.replay");
    const left = await call("/v1/dead-letters", workspaceId);
    expect((await left.json<Page<DeadLetterRecord>>()).items).toEqual([]);
    const rows = await test.runtime.db.forWorkspace(workspaceId).select(auditLog);
    expect(rows).toMatchObject([
      {
        action: "dead_letter.dismissed",
        actor: USER,
        subject: inbound.id,
        before: { handler: "test.poisoned", errorCode: "event.malformed_message" },
      },
    ]);
    expect((await call(path, workspaceId, { method: "DELETE" })).status).toBe(404);
  });
});
