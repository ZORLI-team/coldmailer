/**
 * The subscription keeper (AC-F044-2), a job of the every-minute Cron
 * Trigger (`src/cron/index.ts`). Every CATCHUP_SYNC_MINUTES it scans the
 * connected Microsoft 365 mailboxes and gives each one without a record a
 * due one. Each run it then acts on the records that are due:
 *
 * - a mailbox that may no longer sync loses its subscription and record;
 * - `renew` moves the subscription's end to GRAPH_SUBSCRIPTION_LIFETIME_HOURS
 *   from now and is due again in GRAPH_SUBSCRIPTION_RENEW_HOURS;
 * - `reauthorize` (Graph's reauthorizationRequired) reauthorizes, then renews;
 * - `recreate` (no subscription yet, subscriptionRemoved, or one Graph no
 *   longer knows) makes a new one with a fresh clientState.
 *
 * Something that cannot be done now (no access token, no known API address,
 * Graph unavailable) is logged by code and tried again after
 * CATCHUP_SYNC_MINUTES; it never holds back the other mailboxes.
 */
import { CATCHUP_SYNC_MINUTES, MAILBOXES_MAX } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import {
  createGraphAdapter,
  graphSyncPlan,
  hashClientState,
  newClientState,
  type GraphMailboxAdapter,
} from "@ce/adapters/mail/graph";
import type { EventRuntime } from "../../../../events/runtime.ts";
import { usableMailbox } from "../../../../features/mailboxes/index.ts";
import { microsoftMailboxes } from "./discover.ts";
import type { MailboxRef } from "./overrides.ts";
import {
  dropRecord,
  dueMailboxes,
  forgetSubscription,
  recordOf,
  saveRecord,
  type SubscriptionRecord,
} from "./store.ts";

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
export const SCAN_KEY = "graph_webhooks:next_scan";
export const GRAPH_WEBHOOK_PREFIX = "/v1/webhooks/graph";

export interface KeeperDeps {
  readonly kv: KVNamespace;
  readonly fetch: typeof fetch;
  /** The API's address for the webhooks; null while it is not known yet. */
  readonly apiBase: string | null;
  accessToken(mailbox: MailboxRef): Promise<string | null>;
}

export interface KeeperSummary {
  readonly made: number;
  readonly renewed: number;
  readonly dropped: number;
  readonly deferred: number;
}

type Outcome = "made" | "renewed" | "dropped" | "deferred";

/** Gives every connected Microsoft mailbox without a record a due one. */
async function scan(runtime: EventRuntime, deps: KeeperDeps): Promise<void> {
  const now = runtime.now();
  const next = Number((await deps.kv.get(SCAN_KEY)) ?? 0);
  if (next > now) return;
  for (const mailbox of await microsoftMailboxes(runtime.db))
    if ((await recordOf(deps.kv, mailbox.mailboxId)) === null)
      await saveRecord(deps.kv, {
        ...mailbox,
        subscriptionId: null,
        clientStateHash: null,
        expiresAt: 0,
        dueAt: now,
        action: "recreate",
      });
  await deps.kv.put(SCAN_KEY, String(now + CATCHUP_SYNC_MINUTES * MS_PER_MINUTE));
}

function adapterFor(
  runtime: EventRuntime,
  deps: KeeperDeps,
  record: SubscriptionRecord,
  token: string,
) {
  return createGraphAdapter({
    mailbox: { id: record.mailboxId, address: "" },
    config: {},
    credentials: { kind: "oauth", accessToken: () => Promise.resolve(token) },
    fetch: deps.fetch,
    connect: () => {
      throw new Error("Graph never opens a TCP socket");
    },
    now: runtime.now,
  });
}

async function makeNew(
  adapter: GraphMailboxAdapter,
  deps: KeeperDeps,
  record: SubscriptionRecord,
  apiBase: string,
  now: number,
): Promise<SubscriptionRecord> {
  const plan = graphSyncPlan();
  if (record.subscriptionId !== null) {
    await adapter.removeSubscription(record.subscriptionId).catch(() => undefined);
    await forgetSubscription(deps.kv, record.subscriptionId);
  }
  const clientState = newClientState();
  const made = await adapter.subscribe({
    notificationUrl: `${apiBase}${GRAPH_WEBHOOK_PREFIX}/notifications`,
    lifecycleNotificationUrl: `${apiBase}${GRAPH_WEBHOOK_PREFIX}/lifecycle`,
    clientState,
    expiresAt: now + plan.subscriptionLifetimeSeconds * MS_PER_SECOND,
  });
  return {
    ...record,
    subscriptionId: made.id,
    clientStateHash: await hashClientState(clientState),
    expiresAt: made.expiresAt,
    dueAt: now + plan.renewSubscriptionEverySeconds * MS_PER_SECOND,
    action: "renew",
  };
}

/** Renews (after reauthorizing when asked); null when Graph no longer has the subscription. */
async function renew(
  adapter: GraphMailboxAdapter,
  record: SubscriptionRecord & { subscriptionId: string },
  now: number,
): Promise<SubscriptionRecord | null> {
  const plan = graphSyncPlan();
  if (
    record.action === "reauthorize" &&
    !(await adapter.reauthorizeSubscription(record.subscriptionId))
  )
    return null;
  const renewed = await adapter.renewSubscription(
    record.subscriptionId,
    now + plan.subscriptionLifetimeSeconds * MS_PER_SECOND,
  );
  if (renewed === null) return null;
  return {
    ...record,
    expiresAt: renewed.expiresAt,
    dueAt: now + plan.renewSubscriptionEverySeconds * MS_PER_SECOND,
    action: "renew",
  };
}

async function keepOne(
  runtime: EventRuntime,
  deps: KeeperDeps,
  record: SubscriptionRecord,
  logger: Logger,
): Promise<Outcome> {
  const now = runtime.now();
  const later = async (reason: string): Promise<Outcome> => {
    logger.info("graph subscription deferred", { mailboxId: record.mailboxId, reason });
    await saveRecord(deps.kv, { ...record, dueAt: now + CATCHUP_SYNC_MINUTES * MS_PER_MINUTE });
    return "deferred";
  };
  let usable: boolean;
  try {
    const row = await usableMailbox(runtime.db, record.workspaceId, record.mailboxId);
    usable = row.provider === "microsoft";
  } catch {
    usable = false;
  }
  const token = await deps.accessToken(record);
  if (!usable) {
    if (token !== null && record.subscriptionId !== null)
      await adapterFor(runtime, deps, record, token)
        .removeSubscription(record.subscriptionId)
        .catch(() => undefined);
    await dropRecord(deps.kv, record);
    return "dropped";
  }
  if (deps.apiBase === null) return later("api_base_unknown");
  if (token === null) return later("no_access_token");
  const adapter = adapterFor(runtime, deps, record, token);
  if (record.subscriptionId !== null && record.action !== "recreate") {
    const renewed = await renew(adapter, { ...record, subscriptionId: record.subscriptionId }, now);
    if (renewed !== null) {
      await saveRecord(deps.kv, renewed);
      return "renewed";
    }
  }
  await saveRecord(deps.kv, await makeNew(adapter, deps, record, deps.apiBase, now));
  return "made";
}

export async function keepGraphSubscriptions(
  runtime: EventRuntime,
  logger: Logger,
  deps: KeeperDeps,
): Promise<KeeperSummary> {
  await scan(runtime, deps);
  const counts: Record<Outcome, number> = { made: 0, renewed: 0, dropped: 0, deferred: 0 };
  for (const mailboxId of await dueMailboxes(deps.kv, runtime.now(), MAILBOXES_MAX)) {
    const record = await recordOf(deps.kv, mailboxId);
    if (record === null) continue;
    try {
      counts[await keepOne(runtime, deps, record, logger.child({ mailboxId }))] += 1;
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.warn("graph subscription not kept; tried again later", { mailboxId, code, kind });
      await saveRecord(deps.kv, {
        ...record,
        dueAt: runtime.now() + CATCHUP_SYNC_MINUTES * MS_PER_MINUTE,
      });
      counts.deferred += 1;
    }
  }
  if (counts.made + counts.renewed + counts.dropped + counts.deferred > 0)
    logger.info("graph subscriptions kept", { ...counts });
  return counts;
}
