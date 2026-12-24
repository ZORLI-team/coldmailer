/**
 * The mailboxes API's Workers test harness: guards that record the
 * permissions checked and refuse on request, a caller read from test
 * headers, a fake clock, a random MASTER_KEY per run (shared with the
 * coordinators), provisioned and archived workspaces, provider apps added as
 * an admin would, and a scripted OAuth connector and mail server tester that
 * stand in for Google and the SMTP and IMAP servers (no outside
 * host is called). Fake values only.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import {
  addressChecks,
  asc,
  auditLog,
  createDatabase,
  eq,
  mailboxAppLinks,
  mailboxCredentials,
  mailboxes,
  outboxEvents,
  providerApps,
  resourceScopes,
  vaultEntries,
  type Database,
} from "@ce/db";
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll } from "vitest";
import { migrate } from "../../../events/fixtures/database.ts";
import { recordingQueues } from "../../../events/fixtures/queues.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { API_ORIGIN, APP_ORIGIN, CONFIGURED, testApp } from "../../../http/fixtures/http.ts";
import {
  setPermissionGuard,
  setRecentSignInGuard,
  type Permission,
  type PermissionGuard,
  type RecentSignInGuard,
} from "../../../http/registry.ts";
import { setCallerResolver, type CallerResolver } from "../../../http/routes/events/caller.ts";
import {
  setCoordinatorOverrides,
  type CoordinatorOverrides,
} from "../../../objects/mailbox-coordinator/overrides.ts";
import { OAUTH_PROVIDERS } from "../../../objects/mailbox-coordinator/state.ts";
import { BUILDBASE_ERRORS } from "../../../platform/buildbase/index.ts";
import { activeWorkspaceId, applyAction } from "../../../platform/provisioning/index.ts";
import { keepBuiltInAi } from "../../../platform/provisioning/fixtures/built-in-ai.ts";
import { randomMasterKey } from "../../../platform/vault/fixtures/vault.ts";
import { createVault } from "../../../platform/vault/index.ts";
import { addApp } from "../../provider-apps/add.ts";
import { createMailboxCounters } from "../../provider-apps/index.ts";
import { setMailboxesClock } from "../http/index.ts";
import { oauthConnectors, type OAuthConnector } from "../oauth/connector.ts";
import { mailServerTesters, type MailServerTester } from "../smtp/tester.ts";
import { provider, scriptedConnector, scriptedTester, tester } from "./scripted.ts";

export { provider, tester };

const WORKSPACE = "X-Test-Workspace";
const USER = "X-Test-User";
const DENY = "X-Test-Deny";
const STALE = "X-Test-Stale";

export const START = Date.UTC(2100, 0, 4, 9);
export const API_ORIGIN_CALLBACK = `${API_ORIGIN}/v1/mailboxes/oauth/callback`;
export const clock = new FakeClock(START);
export const checked: Permission[] = [];
export const queues = recordingQueues();
export const coordinatorLogs: string[] = [];
const { app, logs } = testApp();
export { logs };
const masterKey = randomMasterKey();
const bindings = { ...env, ...CONFIGURED, MASTER_KEY: masterKey };
export const db = (): Database => createDatabase(env.DB, { now: () => clock.now() });
export const vault = () =>
  createVault({ db: db(), env: { MASTER_KEY: masterKey }, now: () => clock.now() });

const previous: {
  guard?: PermissionGuard;
  recent?: RecentSignInGuard;
  resolver?: CallerResolver;
  clock?: () => number;
  coordinator?: CoordinatorOverrides;
  removers: (() => void)[];
} = { removers: [] };

/** Installs the harness; `connectors: false` leaves Google without an adapter. */
export function useMailboxesApi(options: { connectors?: boolean; tester?: boolean } = {}): void {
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
      if (workspace === undefined) throw new AppError(BUILDBASE_ERRORS.workspaceRequired);
      return Promise.resolve({ userId: c.req.header(USER) ?? null, workspaceId: workspace });
    });
    previous.clock = setMailboxesClock(() => clock.now());
    previous.coordinator = setCoordinatorOverrides({
      now: () => clock.now(),
      masterKey,
      runtime: {
        producers: queues.producers,
        logSink: (_level, line) => coordinatorLogs.push(line),
      },
    });
    previous.removers.push(
      ...replaceConnectors(options.connectors === false ? null : scriptedConnector()),
    );
    previous.removers.push(replaceTester(options.tester === false ? null : scriptedTester()));
  });
  afterEach(() => {
    provider.reset();
    tester.reset();
  });
  afterAll(() => {
    if (previous.guard !== undefined) setPermissionGuard(previous.guard);
    if (previous.recent !== undefined) setRecentSignInGuard(previous.recent);
    if (previous.resolver !== undefined) setCallerResolver(previous.resolver);
    if (previous.clock !== undefined) setMailboxesClock(previous.clock);
    if (previous.coordinator !== undefined) setCoordinatorOverrides(previous.coordinator);
    for (const remove of previous.removers.splice(0)) remove();
  });
}

/**
 * Puts the scripted connector in place of Google's, or (null)
 * takes out the one the installed adapter registered (T-025),
 * so a test sees a server without them; answers what restores them.
 */
function replaceConnectors(connector: OAuthConnector | null): (() => void)[] {
  return OAUTH_PROVIDERS.map((kind) => {
    const installed = oauthConnectors.get(kind);
    const remove = oauthConnectors.define(kind, connector ?? scriptedConnector());
    if (connector === null) remove();
    return () => {
      remove();
      if (installed !== null) oauthConnectors.define(kind, installed);
    };
  });
}

/**
 * Puts the scripted tester in place of the installed one, or (null) takes
 * out the one the SMTP and IMAP adapter registered (T-026), so a test sees
 * a server without it; answers what restores it.
 */
function replaceTester(replacement: MailServerTester | null): () => void {
  const installed = mailServerTesters.get();
  const remove = mailServerTesters.define(replacement ?? scriptedTester());
  if (replacement === null) remove();
  return () => {
    remove();
    if (installed !== null) mailServerTesters.define(installed);
  };
}

function hexId(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export interface As {
  workspaceId: Id<"ws">;
  userId: string;
  deny?: Permission;
  stale?: boolean;
}

export function member(workspaceId: Id<"ws">): As {
  return { workspaceId, userId: hexId() };
}

/** `key`: the MASTER_KEY, for a harness whose vault has its own. */
export function call(path: string, as: As | null, init: RequestInit = {}, key = masterKey) {
  const headers = new Headers(init.headers);
  headers.set("Origin", APP_ORIGIN);
  if (as !== null) {
    headers.set(USER, as.userId);
    headers.set(WORKSPACE, as.workspaceId);
    if (as.deny !== undefined) headers.set(DENY, as.deny);
    if (as.stale === true) headers.set(STALE, "1");
  }
  return app.request(
    `${API_ORIGIN}${path}`,
    { ...init, headers },
    { ...bindings, MASTER_KEY: key },
  );
}

export function send(method: string, path: string, as: As | null, body?: unknown) {
  return call(path, as, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function changeContext() {
  return {
    runtime: createEventRuntime(env, { now: () => clock.now() }),
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    correlationId: newId("cor"),
  };
}

/** A workspace provisioned as BuildBase's webhook does; `archive` archives it the same way. */
export async function provisionedWorkspace() {
  const buildBaseWorkspaceId = hexId();
  await applyAction(
    { ...changeContext(), deliveryKey: `test:${crypto.randomUUID()}` },
    { kind: "provision", buildBaseWorkspaceId },
  );
  const workspaceId = await activeWorkspaceId(db(), buildBaseWorkspaceId);
  if (workspaceId === null) throw new Error("the workspace was not provisioned");
  await keepBuiltInAi(db(), workspaceId);
  return {
    workspaceId,
    archive: () =>
      applyAction(
        { ...changeContext(), deliveryKey: `test:${crypto.randomUUID()}` },
        { kind: "archive", buildBaseWorkspaceId },
      ),
  };
}

export const FAKE_CLIENT_SECRET = "fake-client-secret-for-mailbox-tests";

/** A provider app added as an admin would, in the workspace or (null) for the instance. */
export async function providerApp(
  account: Id<"ws"> | null,
  name = `google ${crypto.randomUUID().slice(0, 8)}`,
) {
  const row = await addApp(
    {
      runtime: createEventRuntime(env, { now: () => clock.now() }),
      vault: vault(),
      logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
      redirectUri: `${API_ORIGIN}/v1/mailboxes/oauth/callback`,
      mailboxes: createMailboxCounters(),
    },
    account,
    {
      provider: "google",
      name,
      clientId: `fake-client-${crypto.randomUUID()}`,
      clientSecret: FAKE_CLIENT_SECRET,
      audience: "internal",
      publishingStatus: null,
      pubsubTopic: null,
    },
    { actor: "admin", correlationId: newId("cor") },
  );
  return { ...row, id: row.id as Id<"app"> };
}

/** Disables the app, as an admin would from its row. */
export async function setAppDisabled(account: Id<"ws"> | null, id: string) {
  const database = db();
  const scope = account === null ? database.forInstance() : database.forWorkspace(account);
  await database.batch([
    scope.update(providerApps, { disabledAt: clock.now() }, eq(providerApps.id, id)),
  ]);
}

/** Everything a workspace holds about mailboxes. */
export async function rowsOf(workspaceId: Id<"ws">) {
  const scope = db().forWorkspace(workspaceId);
  return {
    mailboxes: await scope.select(mailboxes),
    credentials: await scope.select(mailboxCredentials),
    owners: await scope.select(resourceScopes),
    /** The mailboxes' secrets (the workspace's provider app secrets left out). */
    secrets: (await scope.select(vaultEntries)).filter((entry) =>
      entry.name.startsWith("mailbox."),
    ),
    audit: await scope.select(auditLog, { orderBy: [asc(auditLog.seq)] }),
    events: await scope.select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt)] }),
    /** Hosted SMTP address checks waiting for a code (CR-144). */
    checks: await scope.select(addressChecks),
  };
}

export async function instanceLinks() {
  return await db().forInstance().select(mailboxAppLinks);
}

export { callback, connectOAuth, landing, smtpBody, start } from "./flows.ts";
