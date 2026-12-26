// CR-123 API-3: create routes honour `Idempotency-Key`. The same key and
// body within IDEMPOTENCY_KEY_TTL_SECONDS answer the first answer again and
// create nothing more; the same key with another body is refused; after the
// time is up the key is free again; without the header nothing changes.
import {
  IDEMPOTENCY_KEY_MAX_CHARACTERS,
  IDEMPOTENCY_KEY_TTL_SECONDS,
  IDEMPOTENCY_RUNNING_MINUTES,
} from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import { createDatabase, eq, idempotencyKeys, offers } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { call } from "../mailboxes/fixtures/mailboxes-api.ts";
import { CONTENT, db, member, provisionedWorkspace, useOffers } from "./fixtures/offers.ts";

useOffers();

type As = ReturnType<typeof member>;

function create(as: As, key: string | null, body: object = CONTENT) {
  return call("/v1/offers", as, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key === null ? {} : { "Idempotency-Key": key }),
    },
    body: JSON.stringify(body),
  });
}

async function offerCount(as: As) {
  return (await db().forWorkspace(as.workspaceId).select(offers)).length;
}

describe("Idempotency-Key on create routes", () => {
  it("CR-123 API-3 the same key and body answer the first answer again and create nothing more", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const first = await create(as, "retry-1");
    expect(first.status).toBe(201);
    const made = await first.json<{ id: string }>();
    const again = await create(as, "retry-1");
    expect(again.status).toBe(201);
    expect(again.headers.get("Idempotent-Replayed")).toBe("true");
    expect(await again.json()).toEqual(made);
    expect(await offerCount(as)).toBe(1);
    // Another workspace's key of the same name is its own.
    const other = member((await provisionedWorkspace()).workspaceId);
    expect((await create(other, "retry-1")).status).toBe(201);
    expect(await offerCount(other)).toBe(1);
  });

  it("CR-123 API-3 the same key with another body is refused, and a long key is invalid", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    expect((await create(as, "retry-2")).status).toBe(201);
    const reused = await create(as, "retry-2", { ...CONTENT, name: "Another offer" });
    expect(reused.status).toBe(422);
    expect(await reused.json()).toMatchObject({ error: { code: "idempotency.key_reused" } });
    const long = "k".repeat(IDEMPOTENCY_KEY_MAX_CHARACTERS + 1);
    expect((await create(as, long)).status).toBe(400);
    expect(await offerCount(as)).toBe(1);
  });

  it("CR-123 API-3 a failed request gives the key back, and a kept answer expires", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const refused = { ...member(workspaceId), deny: "offers.update" as const };
    expect((await create(refused, "retry-3")).status).toBe(403);
    expect((await create(as, "retry-3")).status).toBe(201);
    // A key used, for another body, longer ago than the time it is kept for.
    const past = createDatabase(env.DB, {
      now: () => Date.now() - IDEMPOTENCY_KEY_TTL_SECONDS * 1000,
    });
    await past.batch([
      past.forWorkspace(workspaceId).insert(idempotencyKeys, {
        key: "retry-4",
        route: "POST /v1/offers",
        bodyHash: "another body",
        status: 201,
        response: {},
      }),
    ]);
    const later = await create(as, "retry-4");
    expect(later.status).toBe(201);
    expect(later.headers.get("Idempotent-Replayed")).toBeNull();
    expect(await offerCount(as)).toBe(2);
  });

  it("CR-123 API-3 without the header every request creates", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    expect((await create(as, null)).status).toBe(201);
    expect((await create(as, null)).status).toBe(201);
    expect(await offerCount(as)).toBe(2);
  });

  it("CR-223 a first request that never answered is said to be so, not running for good", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    expect((await create(as, "lost")).status).toBe(201);
    const database = db();
    const kept = database.forWorkspace(workspaceId);
    const unanswered = { status: null, response: null };
    await database.batch([
      kept.update(idempotencyKeys, unanswered, eq(idempotencyKeys.key, "lost")),
    ]);
    const running = await create(as, "lost");
    expect(await running.json()).toMatchObject({ error: { code: "idempotency.in_progress" } });
    const createdAt = Date.now() - IDEMPOTENCY_RUNNING_MINUTES * MS_PER_MINUTE - 1000;
    await env.DB.prepare("UPDATE idempotency_keys SET created_at = ? WHERE key = 'lost'")
      .bind(createdAt)
      .run();
    const lost = await create(as, "lost");
    expect(await lost.json()).toMatchObject({ error: { code: "idempotency.unanswered" } });
  });
});
