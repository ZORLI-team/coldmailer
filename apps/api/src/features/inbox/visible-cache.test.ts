import { createDatabase } from "@ce/db";
import { newId, parseId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { claimResource } from "../../platform/ownership/index.ts";
import { visibleMailboxes, type MailboxCache } from "./visible.ts";

beforeAll(() => migrate(env.DB));

describe("the visible-mailbox cache when KV refuses a write", () => {
  it("CR-123 PERF-1 the inbox still answers from D1 when the cache write is refused (429)", async () => {
    const cache: MailboxCache = {
      get: (() => Promise.resolve(null)) as unknown as MailboxCache["get"],
      put: () => Promise.reject(new Error("KV PUT failed: 429 Too Many Requests")),
    };
    const viewer = {
      workspaceId: newId("ws"),
      userId: "usr_1",
      isAdmin: false,
      adminsReadPrivateContent: false,
    };
    await expect(visibleMailboxes(createDatabase(env.DB), cache, viewer)).resolves.toEqual([]);
  });
});

describe("the visible-mailbox cache when a mailbox is connected", () => {
  it("CR-123 FLOW-9 a newly connected mailbox shows at once, not after the cache expires", async () => {
    const entries = new Map<string, string>();
    const cache: MailboxCache = {
      get: ((key: string) => {
        const value = entries.get(key);
        return Promise.resolve(value === undefined ? null : (JSON.parse(value) as unknown));
      }) as unknown as MailboxCache["get"],
      put: (key: string, value: string) => {
        entries.set(key, value);
        return Promise.resolve();
      },
    };
    const workspaceId = newId("ws");
    const viewer = {
      workspaceId,
      userId: "usr_1",
      isAdmin: false,
      adminsReadPrivateContent: false,
    };
    const db = createDatabase(env.DB);
    await expect(visibleMailboxes(db, cache, viewer)).resolves.toEqual([]);
    await db.batch([
      claimResource(db, parseId(workspaceId, "ws"), {
        resourceType: "mailbox",
        resourceId: "mbx_new",
        ownerId: "usr_1",
        scope: "personal",
      }),
    ]);
    const found = await visibleMailboxes(db, cache, viewer);
    expect(found.map((mailbox) => mailbox.id)).toEqual(["mbx_new"]);
  });
});
