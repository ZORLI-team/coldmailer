/**
 * The provider apps API's Workers test harness: guards that record the
 * permissions checked and refuse on request (a missing permission, a stale
 * sign-in), a caller read from test headers, a fake clock, a random
 * MASTER_KEY per run and readers of what landed in D1. Fake values only.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { newId, type Id } from "@ce/core/ids";
import {
  asc,
  auditLog,
  createDatabase,
  outboxEvents,
  providerApps,
  resourceScopes,
  vaultEntries,
  type Database,
} from "@ce/db";
import { createLogger } from "@ce/core/logger";
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { migrate } from "../../../events/fixtures/database.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { API_ORIGIN, CONFIGURED, testApp } from "../../../http/fixtures/http.ts";
import {
  setPermissionGuard,
  setRecentSignInGuard,
  type Permission,
  type PermissionGuard,
  type RecentSignInGuard,
} from "../../../http/registry.ts";
import { setCallerResolver, type CallerResolver } from "../../../http/routes/events/caller.ts";
import { BUILDBASE_ERRORS } from "../../../platform/buildbase/index.ts";
import { randomMasterKey } from "../../../platform/vault/fixtures/vault.ts";
import { markProviderAppBroken } from "../failures.ts";
import { setProviderAppsClock } from "../http/index.ts";

const WORKSPACE = "X-Test-Workspace";
const USER = "X-Test-User";
const DENY = "X-Test-Deny";
const STALE = "X-Test-Stale";

export const START = Date.UTC(2026, 10, 15, 9);
export const clock = new FakeClock(START);
export const checked: Permission[] = [];
const { app, logs } = testApp();
export { logs };
const bindings = { ...env, ...CONFIGURED, MASTER_KEY: randomMasterKey() };
export const db = (): Database => createDatabase(env.DB, { now: () => clock.now() });

const previous: {
  guard?: PermissionGuard;
  recent?: RecentSignInGuard;
  resolver?: CallerResolver;
  clock?: () => number;
} = {};

export function useProviderAppsApi(): void {
  beforeAll(async () => {
    await migrate(env.DB);
    previous.guard = setPermissionGuard((c, permission) => {
      checked.push(permission);
      if (c.req.header(DENY) === permission)
        return Promise.reject(new AppError(CORE_ERRORS.forbidden, { details: { permission } }));
      return Promise.resolve();
    });
    previous.recent = setRecentSignInGuard((c) =>
      c.req.header(STALE) === undefined
        ? Promise.resolve()
        : Promise.reject(new AppError(BUILDBASE_ERRORS.recentSignInRequired)),
    );
    previous.resolver = setCallerResolver((c) => {
      const workspace = c.req.header(WORKSPACE) as Id<"ws"> | undefined;
      const caller = {
        userId: c.req.header(USER) ?? null,
        get workspaceId(): Id<"ws"> {
          if (workspace === undefined) throw new AppError(BUILDBASE_ERRORS.workspaceRequired);
          return workspace;
        },
      };
      return Promise.resolve(caller);
    });
    previous.clock = setProviderAppsClock(() => clock.now());
  });
  afterAll(() => {
    if (previous.guard !== undefined) setPermissionGuard(previous.guard);
    if (previous.recent !== undefined) setRecentSignInGuard(previous.recent);
    if (previous.resolver !== undefined) setCallerResolver(previous.resolver);
    if (previous.clock !== undefined) setProviderAppsClock(previous.clock);
  });
}

/** A BuildBase user id: 24 hex characters. */
export function userId(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export interface As {
  /** The workspace the request names; omitted for the instance admin's routes. */
  workspaceId?: Id<"ws">;
  userId: string;
  /** A permission the guard refuses. */
  deny?: Permission;
  /** The sign-in is too old for a sensitive route. */
  stale?: boolean;
}

export function admin(workspaceId?: Id<"ws">): As {
  return workspaceId === undefined ? { userId: userId() } : { workspaceId, userId: userId() };
}

export function newWorkspace(): Id<"ws"> {
  return newId("ws");
}

export function call(path: string, as: As | null, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (as !== null) {
    headers.set(USER, as.userId);
    if (as.workspaceId !== undefined) headers.set(WORKSPACE, as.workspaceId);
    if (as.deny !== undefined) headers.set(DENY, as.deny);
    if (as.stale === true) headers.set(STALE, "1");
  }
  return app.request(`${API_ORIGIN}${path}`, { ...init, headers }, bindings);
}

export function send(method: string, path: string, as: As | null, body: unknown) {
  return call(path, as, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** A valid Google app body; `overrides` change or add fields. */
export function googleApp(overrides: Record<string, unknown> = {}) {
  return {
    provider: "google",
    name: `Google ${crypto.randomUUID().slice(0, 8)}`,
    clientId: `${crypto.randomUUID()}.apps.googleusercontent.com`,
    clientSecret: `GOCSPX-fake-${crypto.randomUUID()}`,
    audience: "internal",
    ...overrides,
  };
}

/** An app stored for Microsoft while it was supported (before CR-146). */
export async function storedMicrosoftApp(workspaceId: Id<"ws">, name: string): Promise<Id<"app">> {
  const id = newId("app");
  const database = db();
  await database.batch([
    database.forWorkspace(workspaceId).insert(providerApps, {
      id,
      provider: "microsoft",
      name,
      clientId: "fake-client",
      audience: "multi_tenant",
      createdBy: "admin",
      updatedBy: "admin",
    }),
  ]);
  return id;
}

export interface ProviderAppJson {
  id: Id<"app">;
  name: string;
  scope: string;
  secretMasked: string;
  disabled: boolean;
  redirectUri: string;
  health: {
    status: string;
    usable: boolean;
    mailboxes: number;
    refreshFailures: number;
  };
  [key: string]: unknown;
}

export async function added(response: Response): Promise<ProviderAppJson> {
  if (response.status !== 201) throw new Error(`expected 201, got ${String(response.status)}`);
  return (await response.json<{ providerApp: ProviderAppJson }>()).providerApp;
}

export async function listed(path: string, as: As): Promise<ProviderAppJson[]> {
  return (await (await call(path, as)).json<{ items: ProviderAppJson[] }>()).items;
}

/** Everything one account (a workspace, or the instance) holds about provider apps. */
export async function rowsOf(account: Id<"ws"> | null) {
  const scope = account === null ? db().forInstance() : db().forWorkspace(account);
  return {
    apps: await scope.select(providerApps, { orderBy: [asc(providerApps.name)] }),
    owners: await scope.select(resourceScopes),
    secrets: await scope.select(vaultEntries),
    audit: await scope.select(auditLog, { orderBy: [asc(auditLog.seq)] }),
    events: await scope.select(outboxEvents),
  };
}

/** Lines logged by the operations the tests run directly (not through a route). */
export const directLogs: string[] = [];

/** Reports `invalid_client` for the app, as the mailbox coordinator will (T-022). */
export function reportBroken(
  account: Id<"ws"> | null,
  providerAppId: Id<"app">,
  ids: { correlationId?: Id<"cor">; causationId?: Id<"evt"> } = {},
) {
  const correlationId = ids.correlationId ?? newId("cor");
  const runtime = createEventRuntime(env, { now: () => clock.now() });
  const logger = createLogger({
    correlationId,
    sink: (_level, line) => {
      directLogs.push(line);
    },
  });
  return markProviderAppBroken(runtime, logger, {
    providerAppId,
    account,
    actor: "mailbox_coordinator",
    correlationId,
    causationId: ids.causationId ?? null,
  });
}
