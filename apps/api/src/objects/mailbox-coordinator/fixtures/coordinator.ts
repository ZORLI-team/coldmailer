/**
 * The coordinator's Workers test harness: local D1 with the migrations, a
 * fake clock far ahead of real time (so a real alarm never fires by itself;
 * tests run it with `runDurableObjectAlarm`), recording queues, captured log
 * lines, a random MASTER_KEY per run, provisioned and archived workspaces,
 * provider apps added as an admin would, and a scripted token refresher that
 * stands in for the provider (no Google or Microsoft host is called).
 * Fake values only.
 */
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import {
  asc,
  auditLog,
  createDatabase,
  eq,
  outboxEvents,
  providerAppRefreshFailures,
  providerApps,
  vaultEntries,
  type Database,
} from "@ce/db";
import { FakeClock } from "@ce/testing/clock";
import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll } from "vitest";
import { migrate } from "../../../events/fixtures/database.ts";
import { recordingQueues } from "../../../events/fixtures/queues.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { addApp } from "../../../features/provider-apps/add.ts";
import { createMailboxCounters } from "../../../features/provider-apps/index.ts";
import { activeWorkspaceId, applyAction } from "../../../platform/provisioning/index.ts";
import { randomMasterKey } from "../../../platform/vault/fixtures/vault.ts";
import { createVault } from "../../../platform/vault/index.ts";
import { coordinatorFor } from "../client.ts";
import { setCoordinatorOverrides, type CoordinatorOverrides } from "../overrides.ts";
import {
  tokenRefreshers,
  type OAuthProvider,
  type RefreshOutcome,
  type RefreshRequest,
} from "../refresher.ts";
import { saveMailboxTokens } from "../tokens.ts";

export const START = Date.UTC(2100, 0, 4, 9);
export const MS_PER_SECOND = 1000;
export const MS_PER_HOUR = 3_600_000;
const TOKEN_LIFETIME_S = MS_PER_HOUR / MS_PER_SECOND;
export const clock = new FakeClock(START);
export const queues = recordingQueues();
export const logs: string[] = [];
const masterKey = randomMasterKey();
export const db = (): Database => createDatabase(env.DB, { now: () => clock.now() });
export const vault = () =>
  createVault({ db: db(), env: { MASTER_KEY: masterKey }, now: () => clock.now() });

export function runtime() {
  return createEventRuntime(env, {
    now: () => clock.now(),
    producers: queues.producers,
    logSink: (_level, line) => logs.push(line),
  });
}

/** What the scripted refresher was asked, and what it answers next. */
export const refresher = {
  requests: [] as RefreshRequest[],
  answers: [] as unknown[],
  /** Answers each refresh after this promise settles (to hold a refresh open). */
  gate: null as Promise<void> | null,
};

let removeRefreshers: (() => void)[] = [];
let previous: CoordinatorOverrides = {};

export function useCoordinator(): void {
  beforeAll(async () => {
    await migrate(env.DB);
    previous = setCoordinatorOverrides({
      now: () => clock.now(),
      masterKey,
      runtime: { producers: queues.producers, logSink: (_level, line) => logs.push(line) },
    });
    removeRefreshers = (["google", "microsoft"] as const).map((provider: OAuthProvider) =>
      tokenRefreshers.define(provider, {
        async refresh(request) {
          refresher.requests.push(request);
          if (refresher.gate !== null) await refresher.gate;
          const answer = refresher.answers.shift() ?? { kind: "transient", reason: "server_error" };
          if (answer instanceof Error) throw answer;
          return answer as RefreshOutcome;
        },
      }),
    );
  });
  afterEach(() => {
    refresher.requests.length = 0;
    refresher.answers.length = 0;
    refresher.gate = null;
  });
  afterAll(() => {
    setCoordinatorOverrides(previous);
    for (const remove of removeRefreshers) remove();
  });
}

/** A BuildBase workspace id: 24 hex characters. */
export function buildBaseId(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function changeContext() {
  return {
    runtime: runtime(),
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    correlationId: newId("cor"),
  };
}

/** A workspace provisioned as BuildBase's webhook does; `archive` archives it the same way. */
export async function provisionedWorkspace() {
  const buildBaseWorkspaceId = buildBaseId();
  await applyAction(
    { ...changeContext(), deliveryKey: `test:${crypto.randomUUID()}` },
    { kind: "provision", buildBaseWorkspaceId },
  );
  const workspaceId = await activeWorkspaceId(db(), buildBaseWorkspaceId);
  if (workspaceId === null) throw new Error("the workspace was not provisioned");
  return {
    workspaceId,
    archive: () =>
      applyAction(
        { ...changeContext(), deliveryKey: `test:${crypto.randomUUID()}` },
        { kind: "archive", buildBaseWorkspaceId },
      ),
  };
}

export const FAKE_CLIENT_SECRET = "fake-client-secret-for-tests";

/** A provider app added as an admin would, in the workspace or (null) for the instance. */
export async function providerApp(account: Id<"ws"> | null, provider: OAuthProvider = "google") {
  const context = {
    runtime: runtime(),
    vault: vault(),
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    redirectUri: "https://api.example.test/v1/mailboxes/oauth/callback",
    mailboxes: createMailboxCounters(),
  };
  const fields =
    provider === "google"
      ? { audience: "internal" as const, publishingStatus: null, tenantId: null }
      : { audience: "single_tenant" as const, publishingStatus: null, tenantId: "contoso.example" };
  return await addApp(
    context,
    account,
    {
      provider,
      name: `${provider} ${crypto.randomUUID().slice(0, 8)}`,
      clientId: `fake-client-${crypto.randomUUID()}`,
      clientSecret: FAKE_CLIENT_SECRET,
      pubsubTopic: null,
      secretExpiresAt: null,
      ...fields,
    },
    { actor: "usr_admin", correlationId: newId("cor") },
  );
}

/** Disables or enables the app, as an admin would from its row. */
export async function setAppDisabled(account: Id<"ws"> | null, id: string, disabled: boolean) {
  const database = db();
  const scope = account === null ? database.forInstance() : database.forWorkspace(account);
  await database.batch([
    scope.update(
      providerApps,
      { disabledAt: disabled ? clock.now() : null },
      eq(providerApps.id, id),
    ),
  ]);
}

export interface Connected {
  mailboxId: Id<"mbx">;
  workspaceId: Id<"ws">;
  providerAppId: Id<"app">;
  stub: ReturnType<typeof coordinatorFor>;
}

/** Connects a mailbox as T-023 will: tokens into the vault, then `track`. */
export async function connect(
  workspaceId: Id<"ws">,
  app: { id: string; workspaceId: string | null; provider: OAuthProvider },
  options: { expiresInMs?: number; refreshToken?: string | null } = {},
): Promise<Connected> {
  const mailboxId = newId("mbx");
  const providerAppId = app.id as Id<"app">;
  await saveMailboxTokens(
    vault().forWorkspace(workspaceId),
    mailboxId,
    {
      accessToken: "fake-access-token-0",
      refreshToken:
        options.refreshToken === undefined ? "fake-refresh-token-0" : options.refreshToken,
    },
    { actor: "usr_owner", correlationId: newId("cor") },
  );
  const stub = coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId);
  await stub.track({
    mailboxId,
    workspaceId,
    provider: app.provider,
    providerAppId,
    providerAppScope: app.workspaceId === null ? "instance" : "workspace",
    scopes: ["https://mail.google.example/scope"],
    expiresAt: clock.now() + (options.expiresInMs ?? MS_PER_HOUR),
    correlationId: newId("cor"),
  });
  return { mailboxId, workspaceId, providerAppId, stub };
}

/** Runs the coordinator's alarm now, as Cloudflare would at its time. */
export async function fireAlarm(connected: Pick<Connected, "stub">): Promise<boolean> {
  return await runDurableObjectAlarm(connected.stub);
}

export function refreshed(accessToken: string, refreshToken: string | null = null): RefreshOutcome {
  return { kind: "refreshed", accessToken, expiresInSeconds: TOKEN_LIFETIME_S, refreshToken };
}

/** The mailbox's events in the workspace's outbox, oldest first. */
export async function eventsOf(workspaceId: Id<"ws">, mailboxId: Id<"mbx">) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
  return rows.filter((row) => row.subject === `mailbox:${mailboxId}`);
}

export async function eventsOfApp(account: Id<"ws"> | null, providerAppId: string) {
  const scope = account === null ? db().forInstance() : db().forWorkspace(account);
  const rows = await scope.select(outboxEvents);
  return rows.filter((row) => row.subject === `provider_app:${providerAppId}`);
}

export async function refreshFailuresOf(account: Id<"ws"> | null, providerAppId: string) {
  const scope = account === null ? db().forInstance() : db().forWorkspace(account);
  const rows = await scope.select(providerAppRefreshFailures);
  return rows.filter((row) => row.providerAppId === providerAppId);
}

export async function secretsOf(workspaceId: Id<"ws">) {
  const scope = db().forWorkspace(workspaceId);
  return {
    entries: await scope.select(vaultEntries),
    audit: await scope.select(auditLog, { orderBy: [asc(auditLog.seq)] }),
  };
}

export async function appRow(account: Id<"ws"> | null, id: string) {
  const scope = account === null ? db().forInstance() : db().forWorkspace(account);
  const [row] = await scope.select(providerApps, { where: eq(providerApps.id, id), limit: 1 });
  return row;
}
