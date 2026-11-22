/**
 * First-run setup test harness: a fake BuildBase reached through the global
 * fetch (any other outbound request fails the test), a Worker environment
 * with a random SETUP_TOKEN and MASTER_KEY, and a clean instance after each
 * test. Fake values only; no key is ever written down.
 */
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { asc, auditLog, dataKeys, outboxEvents, settings, vaultEntries } from "@ce/db";
import { createFakeBuildBase, type FakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, vi } from "vitest";
import { CONFIGURED } from "../../../http/fixtures/http.ts";
import { migrate } from "../../../events/fixtures/database.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { INSTANCE_ACCOUNT, kvSettingsCache } from "../../settings/index.ts";
import { randomMasterKey } from "../../vault/fixtures/vault.ts";
import type { BuildBaseCredentials } from "../credentials.ts";
import { SETUP_SECTION_KEY } from "../state.ts";
import { forgetIsolateSetup } from "../isolate-cache.ts";
import { setupOf } from "../worker.ts";

export const FAKE_BUILDBASE_URL = "https://buildbase.test";

export interface SetupHarness {
  fake: FakeBuildBase;
  clock: FakeClock;
  /** The Worker environment: bindings, variables, SETUP_TOKEN and MASTER_KEY. */
  workerEnv: typeof env & typeof CONFIGURED & { SETUP_TOKEN: string; MASTER_KEY: string };
  setupToken: string;
  /** Origins of every outbound request. */
  outbound: string[];
  /** Details the fake accepts. */
  credentials(): BuildBaseCredentials;
}

function randomToken(): string {
  return `setup-${crypto.randomUUID()}`;
}

/** Stubs the global fetch so only the fake BuildBase answers. */
function routeFetchTo(fake: FakeBuildBase, outbound: string[]): void {
  const fakeOrigin = new URL(fake.baseUrl).origin;
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    outbound.push(url.origin);
    if (url.origin !== fakeOrigin)
      return Promise.reject(new Error(`unexpected outbound request to ${url.origin}`));
    return fake.fetch(input, init);
  });
}

/** Empties the instance's setup state, secrets, audit and outbox rows, and the cached state. */
export async function resetInstance(): Promise<void> {
  const runtime = createEventRuntime(env);
  const instance = runtime.db.forInstance();
  await runtime.db.batch([
    instance.delete(settings),
    instance.delete(vaultEntries),
    instance.delete(dataKeys),
    instance.delete(auditLog),
    instance.delete(outboxEvents),
  ]);
  await kvSettingsCache(env.CACHE).clear(INSTANCE_ACCOUNT, SETUP_SECTION_KEY);
  forgetIsolateSetup(env.CACHE);
}

export function useSetupHarness(): SetupHarness {
  const clock = new FakeClock(Date.UTC(2026, 10, 15));
  const fake = createFakeBuildBase({ clock, baseUrl: FAKE_BUILDBASE_URL });
  const setupToken = randomToken();
  const outbound: string[] = [];
  const harness: SetupHarness = {
    fake,
    clock,
    setupToken,
    outbound,
    workerEnv: { ...env, ...CONFIGURED, SETUP_TOKEN: setupToken, MASTER_KEY: randomMasterKey() },
    credentials: () => ({
      serverUrl: FAKE_BUILDBASE_URL,
      orgId: fake.config.orgId,
      clientId: fake.config.clientId,
      clientSecret: fake.config.clientSecret,
      apiToken: fake.config.apiToken,
    }),
  };
  beforeAll(async () => {
    await migrate(env.DB);
    routeFetchTo(fake, outbound);
  });
  afterEach(async () => {
    await resetInstance();
    outbound.length = 0;
  });
  return harness;
}

/** Setup on the test Worker's bindings, as sign-in (T-014) will call it. */
export function setupFor(harness: SetupHarness) {
  return setupOf(
    harness.workerEnv,
    createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  );
}

/** The instance's audit rows, oldest first. */
export async function instanceAudit() {
  const runtime = createEventRuntime(env);
  return runtime.db.forInstance().select(auditLog, { orderBy: [asc(auditLog.seq)] });
}

/** Everything the instance stores about setup, as text, to search for secrets. */
export async function storedText(): Promise<string> {
  const runtime = createEventRuntime(env);
  const instance = runtime.db.forInstance();
  const rows = await Promise.all([
    instance.select(settings),
    instance.select(vaultEntries),
    instance.select(auditLog),
    instance.select(outboxEvents),
  ]);
  return JSON.stringify(rows);
}
