/**
 * `Idempotency-Key` on create routes (CR-123, API-3). A caller that may send
 * the same create twice (a retry after a timeout) names it with a key of at
 * most IDEMPOTENCY_KEY_MAX_CHARACTERS. The first request claims the key in
 * the caller's workspace; once it succeeds its status and answer are kept
 * for IDEMPOTENCY_KEY_TTL_SECONDS, and the same key with the same body
 * answers them again (with `Idempotent-Replayed: true`) without creating
 * anything. The same key with another route or body is refused
 * (`idempotency.key_reused`), and while the first request runs a repeat is
 * refused (`idempotency.in_progress`). A request that fails gives the key
 * back, so the caller may retry with it. One that never answered (the Worker
 * stopped) is said to be so after IDEMPOTENCY_RUNNING_MINUTES
 * (`idempotency.unanswered`, CR-223). Without the header nothing changes.
 */
import {
  IDEMPOTENCY_KEY_MAX_CHARACTERS,
  IDEMPOTENCY_KEY_TTL_SECONDS,
  IDEMPOTENCY_RUNNING_MINUTES,
} from "@ce/core/constants";
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import { MS_PER_MINUTE, MS_PER_SECOND } from "@ce/core/time";
import { and, eq, idempotencyKeys, lt, type Database, type ScopedRepository } from "@ce/db";
import type { Context, MiddlewareHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { createEventRuntime } from "../../events/runtime.ts";
import { HTTP_ERRORS } from "../errors.ts";
import { callerOf } from "../routes/events/caller.ts";
import type { AppEnv } from "../types.ts";

export const IDEMPOTENCY_HEADER = "Idempotency-Key";
export const REPLAYED_HEADER = "Idempotent-Replayed";

/** The OpenAPI parameter create routes list. */
export const IDEMPOTENCY_PARAMETER = Object.freeze({
  name: IDEMPOTENCY_HEADER,
  in: "header" as const,
  required: false,
  schema: { type: "string" as const, maxLength: IDEMPOTENCY_KEY_MAX_CHARACTERS },
  description: `Optional. A key you choose (at most ${String(IDEMPOTENCY_KEY_MAX_CHARACTERS)} characters) so a retried create is not made twice: the same key and body within ${String(IDEMPOTENCY_KEY_TTL_SECONDS)} seconds answer the first answer again, with \`${REPLAYED_HEADER}: true\`.`,
});

interface Store {
  readonly db: Database;
  readonly now: () => number;
  readonly workspace: ScopedRepository;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function keyOf(c: Context<AppEnv>): string | null {
  const value = c.req.header(IDEMPOTENCY_HEADER)?.trim() ?? "";
  if (value === "") return null;
  if (value.length > IDEMPOTENCY_KEY_MAX_CHARACTERS)
    throw new AppError(CORE_ERRORS.invalidInput, {
      details: { source: "header", issues: [`${IDEMPOTENCY_HEADER}: too_long`] },
    });
  return value;
}

/** Claims the key, or answers the request already made with it. */
async function claim(
  c: Context<AppEnv>,
  { db, now, workspace }: Store,
  entry: { key: string; route: string; bodyHash: string },
): Promise<Response | null> {
  const expired = lt(
    idempotencyKeys.createdAt,
    now() - IDEMPOTENCY_KEY_TTL_SECONDS * MS_PER_SECOND,
  );
  const byKey = eq(idempotencyKeys.key, entry.key);
  await db.batch([workspace.delete(idempotencyKeys, and(byKey, expired))]);
  try {
    await db.batch([workspace.insert(idempotencyKeys, { ...entry, status: null, response: null })]);
    return null;
  } catch (error) {
    if (!isAppError(error) || error.code !== CORE_ERRORS.conflict.code) throw error;
  }
  const [first] = await workspace.select(idempotencyKeys, { where: byKey, limit: 1 });
  if (first === undefined) throw new AppError(HTTP_ERRORS.idempotencyInProgress);
  if (first.route !== entry.route || first.bodyHash !== entry.bodyHash)
    throw new AppError(HTTP_ERRORS.idempotencyKeyReused);
  if (first.status === null)
    throw new AppError(
      now() - first.createdAt < IDEMPOTENCY_RUNNING_MINUTES * MS_PER_MINUTE
        ? HTTP_ERRORS.idempotencyInProgress
        : HTTP_ERRORS.idempotencyUnanswered,
    );
  c.header(REPLAYED_HEADER, "true");
  return c.json(first.response, first.status as ContentfulStatusCode);
}

/** Keeps a successful answer under the key; gives the key back otherwise. */
async function settle(c: Context<AppEnv>, { db, workspace }: Store, key: string) {
  const byKey = eq(idempotencyKeys.key, key);
  const status = c.res.status;
  if (!c.res.ok) {
    await db.batch([workspace.delete(idempotencyKeys, byKey)]);
    return;
  }
  const response: unknown = await c.res
    .clone()
    .json()
    .catch(() => null);
  await db.batch([workspace.update(idempotencyKeys, { status, response }, byKey)]);
}

export function idempotencyMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next): Promise<Response | undefined> => {
    const key = keyOf(c);
    const route = `${c.req.method} ${new URL(c.req.url).pathname}`;
    if (key === null) {
      await next();
      return undefined;
    }
    const { workspaceId } = await callerOf(c);
    const { db, now } = createEventRuntime(c.env);
    const store: Store = { db, now, workspace: db.forWorkspace(workspaceId) };
    const { workspace } = store;
    const bodyHash = await sha256Hex(await c.req.text());
    const answered = await claim(c, store, { key, route, bodyHash });
    if (answered !== null) return answered;
    try {
      await next();
    } catch (error) {
      await db.batch([workspace.delete(idempotencyKeys, eq(idempotencyKeys.key, key))]);
      throw error;
    }
    await settle(c, store, key);
    return undefined;
  };
}
