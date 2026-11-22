/**
 * Idempotency keys of create requests (CR-123, API-3): a caller that sends
 * `Idempotency-Key` on a create route gets the first answer again when it
 * repeats the same key with the same body within IDEMPOTENCY_KEY_TTL_SECONDS.
 * One row per workspace and key: the route and a hash of the body it was
 * first used with, and once the first request finished, its status and
 * answer (null while it runs, so a repeat in the meantime is refused).
 */
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const idempotencyKeys = sqliteTable(
  "idempotency_keys",
  {
    ...scopeColumns(),
    key: text("key").notNull(),
    /** `POST /v1/offers`: the method and the route's path. */
    route: text("route").notNull(),
    /** SHA-256 of the request body, hex. */
    bodyHash: text("body_hash").notNull(),
    status: integer("status"),
    /** The first answer's JSON body. */
    response: text("response", { mode: "json" }),
  },
  (table) => [uniqueIndex("idempotency_keys_workspace_key").on(table.workspaceId, table.key)],
);
