/**
 * The unsubscribe routes' Workers test harness: the API app on local D1
 * with a random MASTER_KEY per run, a fake clock, tokens signed as the send
 * interface will sign them, and the suppression rows and events tests read.
 * Fake values only; no mail is sent.
 */
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { asc, createDatabase, eq, outboxEvents, suppressions, type Database } from "@ce/db";
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { migrate } from "../../../events/fixtures/database.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { API_ORIGIN, CONFIGURED, testApp } from "../../../http/fixtures/http.ts";
import { randomMasterKey } from "../../../platform/vault/fixtures/vault.ts";
import { addressHashOf } from "../address.ts";
import type { SuppressContext } from "../suppress.ts";
import { createUnsubscribeToken } from "../token.ts";
import { setUnsubscribeClock } from "../unsubscribe.ts";

export const START = Date.UTC(2100, 0, 4, 9);
export const clock = new FakeClock(START);
export const masterKey = randomMasterKey();
const { app, logs } = testApp();
export { logs };
const bindings = { ...env, ...CONFIGURED, MASTER_KEY: masterKey };
export const db = (): Database => createDatabase(env.DB, { now: () => clock.now() });

let previous: (() => number) | null = null;

export function useSuppressionApi(): void {
  beforeAll(async () => {
    await migrate(env.DB);
    previous = setUnsubscribeClock(() => clock.now());
  });
  afterAll(() => {
    if (previous !== null) setUnsubscribeClock(previous);
  });
}

/** A unique recipient address for one test. */
export function recipient(label = "priya"): string {
  return `${label}.${crypto.randomUUID().slice(0, 8)}@northwind.example`;
}

/** A token for `address`, signed as the send interface signs one. */
export async function tokenFor(
  workspaceId: Id<"ws">,
  address: string,
  messageId: Id<"msg"> | null = newId("msg"),
): Promise<string> {
  return createUnsubscribeToken(masterKey, {
    workspaceId,
    addressHash: await addressHashOf(address),
    messageId,
  });
}

/** A request to `/u/{token}` as a mail client, a person or a scanner sends it. */
export function call(path: string, init: RequestInit = {}): Promise<Response> {
  return Promise.resolve(app.request(`${API_ORIGIN}${path}`, init, bindings));
}

/** The one-click POST of RFC 8058, as a mail client sends it. */
export function oneClick(token: string): Promise<Response> {
  return call(`/u/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "List-Unsubscribe=One-Click",
  });
}

/** The confirm page's button, as the browser posts it. */
export function confirmOnPage(token: string): Promise<Response> {
  return call(`/u/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "List-Unsubscribe=One-Click&confirm=page",
  });
}

/** The suppression row of `address`, or undefined. */
export async function suppressionRow(address: string) {
  const [row] = await db()
    .forInstance()
    .select(suppressions, { where: eq(suppressions.addressHash, await addressHashOf(address)) });
  return row;
}

/** The workspace's suppression and unsubscribe events, oldest first. */
export async function suppressionEvents(workspaceId: Id<"ws">) {
  return (
    await db()
      .forWorkspace(workspaceId)
      .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt)] })
  ).filter((event) => event.type === "unsubscribe.received" || event.type === "contact.suppressed");
}

/** What `suppress` runs with in a caller such as triage or delete-person. */
export function suppressContext(): SuppressContext {
  return {
    runtime: createEventRuntime(env, { now: () => clock.now() }),
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  };
}
