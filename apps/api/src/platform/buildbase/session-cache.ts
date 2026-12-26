/**
 * The session cache in KV (AC-F011-2). A session BuildBase confirmed is
 * trusted for SESSION_CACHE_SECONDS from that check, by its own timestamp;
 * after that the next request asks BuildBase again. What a member may do in
 * a workspace is cached the same way, per session and workspace.
 *
 * Keys hold a SHA-256 of the session id, never the id itself. The entry also
 * keeps when the person signed in through us (for AC-F011-4); it lives long
 * enough to answer that, and when it is gone the sign-in counts as old. KV
 * is never the source of truth: a miss asks BuildBase.
 */
import {
  KV_TTL_MIN_SECONDS,
  RECENT_SIGNIN_FOR_SENSITIVE_MINUTES,
  SESSION_CACHE_SECONDS,
  SESSION_STALE_GRACE_SECONDS,
} from "@ce/core/constants";
import { MS_PER_SECOND, SECONDS_PER_MINUTE } from "@ce/core/time";
import { z } from "zod";
import type { MemberAccess } from "./permissions.ts";

const userSchema = z.strictObject({
  id: z.string().min(1),
  email: z.string(),
  name: z.string().optional(),
});
export type SessionUser = z.infer<typeof userSchema>;

const sessionEntrySchema = z.strictObject({
  user: userSchema,
  /** When the person signed in through `POST /v1/auth/verify`; null when unknown. */
  signedInAt: z.number().int().nullable(),
  checkedAt: z.number().int(),
});
export type SessionEntry = z.infer<typeof sessionEntrySchema>;

const accessEntrySchema = z.strictObject({
  access: z.strictObject({
    role: z.string().nullable(),
    isOwner: z.boolean(),
    permissions: z.array(z.string()),
  }),
  checkedAt: z.number().int(),
});

export interface AccessEntry {
  readonly access: MemberAccess;
  readonly checkedAt: number;
}

export interface SessionCache {
  /** The entry, fresh or not (callers decide with `isFresh`), or null on a miss. */
  read(sessionId: string): Promise<SessionEntry | null>;
  write(sessionId: string, entry: SessionEntry): Promise<void>;
  clear(sessionId: string): Promise<void>;
  /** What the session's person may do in a BuildBase workspace, and when it was checked. */
  readAccess(sessionId: string, workspaceId: string): Promise<AccessEntry | null>;
  writeAccess(sessionId: string, workspaceId: string, access: MemberAccess): Promise<void>;
  isFresh(checkedAt: number): boolean;
}

export const SESSION_KEY_PREFIX = "session:";

/** The hex SHA-256 of a session id, so KV never holds the id. */
export async function sessionDigest(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionId));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function kvSessionCache(kv: KVNamespace, now: () => number): SessionCache {
  const freshFor = SESSION_CACHE_SECONDS * MS_PER_SECOND;
  const keepSession = Math.max(
    KV_TTL_MIN_SECONDS,
    SESSION_CACHE_SECONDS,
    RECENT_SIGNIN_FOR_SENSITIVE_MINUTES * SECONDS_PER_MINUTE,
  );
  // As long as a session is trusted without BuildBase, or the grace would end with this (CR-223).
  const keepAccess = Math.max(
    KV_TTL_MIN_SECONDS,
    SESSION_CACHE_SECONDS,
    SESSION_STALE_GRACE_SECONDS,
  );
  const sessionKey = async (id: string) => `${SESSION_KEY_PREFIX}${await sessionDigest(id)}`;
  const accessKey = async (id: string, workspaceId: string) =>
    `${await sessionKey(id)}:workspace:${workspaceId}`;
  const isFresh = (checkedAt: number) => {
    const age = now() - checkedAt;
    return age >= 0 && age < freshFor;
  };

  return Object.freeze({
    isFresh,
    async read(sessionId) {
      const parsed = sessionEntrySchema.safeParse(
        await kv.get(await sessionKey(sessionId), "json"),
      );
      return parsed.success ? parsed.data : null;
    },
    async write(sessionId, entry) {
      await kv.put(await sessionKey(sessionId), JSON.stringify(entry), {
        expirationTtl: keepSession,
      });
    },
    async clear(sessionId) {
      const prefix = await sessionKey(sessionId);
      const listed = await kv.list({ prefix });
      await Promise.all(
        [prefix, ...listed.keys.map((key) => key.name)].map((key) => kv.delete(key)),
      );
    },
    async readAccess(sessionId, workspaceId) {
      const raw = await kv.get(await accessKey(sessionId, workspaceId), "json");
      const parsed = accessEntrySchema.safeParse(raw);
      return parsed.success ? parsed.data : null;
    },
    async writeAccess(sessionId, workspaceId, access) {
      const entry = { access, checkedAt: now() };
      await kv.put(await accessKey(sessionId, workspaceId), JSON.stringify(entry), {
        expirationTtl: keepAccess,
      });
    },
  } satisfies SessionCache);
}
