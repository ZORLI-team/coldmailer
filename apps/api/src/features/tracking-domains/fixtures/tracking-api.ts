/**
 * The tracking domains API's Workers test harness, on top of the mailboxes
 * harness (its guards, caller, fake clock, MASTER_KEY and provisioned
 * workspaces): the fake Cloudflare for SaaS API in place of the tracking
 * domains' `fetch`, the same fake clock, an instance set up with a fake
 * zone and token, and the workspace's rows. Fake values only; no real host
 * is asked.
 */
import type { Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { auditLog, eq, settings, trackingDomains, trackingHostnames } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { INSTANCE_ACCOUNT, settingsCacheKey } from "../../../platform/settings/index.ts";
import {
  clock,
  db,
  send,
  useMailboxesApi,
  vault,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";
import type { TrackingContext } from "../context.ts";
import { setTrackingClock } from "../http/index.ts";
import { setTrackingFetch } from "../network.ts";
import { TRACKING_SECTION } from "../settings.ts";
import { createFakeSaas } from "./fake-cloudflare.ts";

export {
  call,
  checked,
  clock,
  db,
  logs,
  member,
  provisionedWorkspace,
  send,
  vault,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

export const saas = createFakeSaas();
export const ZONE = {
  id: "zone-saas-1",
  name: "coldmailer.example",
  fallbackOrigin: "track.coldmailer.example",
};
export const TOKEN = "fake-saas-token-for-tracking-tests-9c1d";

export function useTrackingApi(): void {
  useMailboxesApi();
  const previous: { clock?: () => number; fetch?: Parameters<typeof setTrackingFetch>[0] } = {};
  beforeAll(() => {
    previous.clock = setTrackingClock(() => clock.now());
    previous.fetch = setTrackingFetch(saas.fetch);
  });
  afterEach(async () => {
    saas.reset();
    await clearInstance();
  });
  afterAll(() => {
    if (previous.clock !== undefined) setTrackingClock(previous.clock);
    if (previous.fetch !== undefined) setTrackingFetch(previous.fetch);
  });
}

/** Forgets the instance's setup, token and hostnames, so each test starts from none. */
async function clearInstance(): Promise<void> {
  const database = db();
  const instance = database.forInstance();
  await database.batch([
    instance.delete(trackingHostnames),
    instance.delete(settings, eq(settings.section, TRACKING_SECTION)),
  ]);
  await env.CACHE.delete(settingsCacheKey(INSTANCE_ACCOUNT, TRACKING_SECTION));
  await vault()
    .forInstance()
    .delete("tracking_domains.cloudflare_token", { actor: "test", correlationId: "cor_test" })
    .catch(() => undefined);
}

/** A unique customer hostname for one test. */
export function uniqueHostname(label = "track"): string {
  return `${label}.brand-${crypto.randomUUID().slice(0, 8)}.example`;
}

/** The fake zone and token in Cloudflare, connected by the instance admin. */
export async function connectInstance(as: As): Promise<void> {
  saas.tokens.add(TOKEN);
  saas.zones.push({ ...ZONE });
  const response = await send("PUT", "/v1/tracking-domains/setup", as, {
    zoneId: ZONE.id,
    token: TOKEN,
  });
  expect(response.status).toBe(200);
}

/** The context the cron job runs with, on the harness's database, clock and vault. */
export function jobContext(): TrackingContext {
  const runtime = createEventRuntime(env, { now: () => clock.now() });
  const logger = createLogger({ correlationId: "cor_job", sink: () => undefined });
  return { runtime, logger, vault: vault(), fetch: saas.fetch };
}

/** The workspace's tracking domains, the instance's hostname entries for them, and their audit. */
export async function trackingRowsOf(workspaceId: Id<"ws">) {
  const database = db();
  const domains = await database.forWorkspace(workspaceId).select(trackingDomains);
  const ids = new Set(domains.map((row) => row.id));
  const hostnames = (await database.forInstance().select(trackingHostnames)).filter(
    (row) => row.domainWorkspaceId === workspaceId,
  );
  const audit = (await database.forWorkspace(workspaceId).select(auditLog)).filter((row) =>
    row.action.startsWith("tracking_domain."),
  );
  return { domains, ids, hostnames, audit };
}

export interface TrackingDomainJson {
  id: string;
  hostname: string;
  websiteUrl: string;
  status: string;
  problem: string | null;
  cname: { type: string; host: string; value: string | null };
  tracking: boolean;
}
