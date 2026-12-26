/**
 * API key sign-in (AC-F048-3), wrapped around the session guards the route
 * registry runs (`src/http/routes/index.ts`). A request carrying
 * `Authorization: Bearer cmk.…` is the key's, never a session's: the key
 * must exist in the workspace it names, not be revoked, match its hash, and
 * its workspace must be active; it may use a route only when its role held
 * that route's permission when it was made. Instance permissions and routes
 * that need a recent sign-in are refused to keys. The caller is the key's
 * workspace, acting as the key (`key_…`), so items "your own" stay its
 * maker's. Any other request goes to the session guards as before.
 */
import { SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { MS_PER_SECOND } from "@ce/core/time";
import { and, apiKeys, eq, isNull, lt, or, type Database } from "@ce/db";
import type { Context } from "hono";
import type { WorkerBindings } from "../../config/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import type { PermissionGuard, RecentSignInGuard } from "../../http/registry.ts";
import type { CallerResolver } from "../../http/routes/events/caller.ts";
import type { AppEnv } from "../../http/types.ts";
import { isWorkspaceActive } from "../../platform/provisioning/index.ts";
import { webhookNow } from "../webhooks-out/network.ts";
import { API_KEY_ERRORS } from "./errors.ts";
import { looksLikeKey, parseKey } from "./token.ts";
import { sameDigest, sha256Hex } from "../../platform/digest.ts";

const BEARER = /^Bearer\s+(\S+)$/i;
const INSTANCE_PREFIX = "instance_";
const PUBLIC = "public";

export interface KeyPrincipal {
  readonly keyId: Id<"key">;
  readonly workspaceId: Id<"ws">;
  readonly permissions: readonly string[];
}

const principals = new WeakMap<Request, Promise<KeyPrincipal | null>>();

function presented(c: Context<AppEnv>): string | null {
  const match = BEARER.exec(c.req.header("Authorization") ?? "");
  const token = match?.[1];
  return token !== undefined && looksLikeKey(token) ? token : null;
}

function refused(reason: string): AppError {
  return new AppError(API_KEY_ERRORS.invalid, { details: { reason } });
}

/** The key behind `token`, or the reason it is refused; records when it was last used. */
export async function verifyKey(db: Database, token: string, now: number): Promise<KeyPrincipal> {
  const parsed = parseKey(token);
  if (parsed === null) throw refused("malformed");
  const repository = db.forWorkspace(parsed.workspaceId);
  const [row] = await repository.select(apiKeys, { where: eq(apiKeys.id, parsed.keyId) });
  if (row === undefined || !sameDigest(await sha256Hex(parsed.secret), row.secretHash))
    throw refused("unknown");
  if (row.revokedAt !== null) throw refused("revoked");
  if (!(await isWorkspaceActive(db, parsed.workspaceId))) throw refused("workspace_inactive");
  const stale = now - SESSION_CACHE_SECONDS * MS_PER_SECOND;
  if (row.lastUsedAt === null || row.lastUsedAt < stale)
    await db.batch([
      repository.update(
        apiKeys,
        { lastUsedAt: now },
        and(eq(apiKeys.id, row.id), or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, stale))),
      ),
    ]);
  return Object.freeze({
    keyId: parsed.keyId,
    workspaceId: parsed.workspaceId,
    permissions: row.permissions,
  });
}

/** The request's API key, verified once per request; null for a request without one. */
export function apiKeyOf(c: Context<AppEnv>): Promise<KeyPrincipal | null> {
  const known = principals.get(c.req.raw);
  if (known !== undefined) return known;
  const token = presented(c);
  const env: WorkerBindings = c.env;
  const principal =
    token === null
      ? Promise.resolve(null)
      : verifyKey(createEventRuntime(env).db, token, webhookNow());
  principals.set(c.req.raw, principal);
  return principal;
}

export function withApiKeys(guard: PermissionGuard): PermissionGuard {
  return async (c, permission) => {
    const key = await apiKeyOf(c);
    if (key === null) return guard(c, permission);
    if (permission === PUBLIC) return;
    if (permission.startsWith(INSTANCE_PREFIX) || !key.permissions.includes(permission))
      throw new AppError(CORE_ERRORS.forbidden, { details: { permission } });
  };
}

export function withApiKeysRecentSignIn(guard: RecentSignInGuard): RecentSignInGuard {
  return async (c) => {
    if ((await apiKeyOf(c)) === null) return guard(c);
    throw new AppError(API_KEY_ERRORS.signInRequired);
  };
}

export function withApiKeysCaller(resolver: CallerResolver): CallerResolver {
  return async (c) => {
    const key = await apiKeyOf(c);
    if (key === null) return resolver(c);
    return Object.freeze({ workspaceId: key.workspaceId, userId: key.keyId });
  };
}
