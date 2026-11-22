import { createDatabase } from "@ce/db";
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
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
