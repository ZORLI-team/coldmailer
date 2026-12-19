/**
 * The webhooks and API keys Workers test harness, on top of the mailboxes
 * harness (its guards, caller, fake clock, MASTER_KEY and provisioned
 * workspaces): the fake receiver in place of the deliveries' `fetch`, the
 * same fake clock, API key sign-in wrapped around the harness's guards (as
 * `src/http/routes/index.ts` wraps the session guards), and fixed role maps
 * in place of BuildBase's. Fake values only; no real host is asked.
 */
import { createLogger } from "@ce/core/logger";
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { runHandler } from "../../../events/run-handler.ts";
import {
  setPermissionGuard,
  setRecentSignInGuard,
  type PermissionGuard,
  type RecentSignInGuard,
} from "../../../http/registry.ts";
import { setCallerResolver, type CallerResolver } from "../../../http/routes/events/caller.ts";
import { webhookRetries } from "@ce/db";
import {
  clock,
  db,
  queues,
  useMailboxesApi,
  vault,
} from "../../mailboxes/fixtures/mailboxes-api.ts";
import {
  roleMaps,
  setRoleSource,
  withApiKeys,
  withApiKeysCaller,
  withApiKeysRecentSignIn,
  type RoleSource,
} from "../../api-keys/index.ts";
import type { WebhookContext } from "../context.ts";
import { webhookDeliverer } from "../fanout.ts";
import { setWebhookClock, setWebhookFetch } from "../network.ts";
import { createReceiver } from "./receiver.ts";

export {
  call,
  checked,
  clock,
  db,
  logs,
  member,
  provisionedWorkspace,
  queues,
  send,
  vault,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

export const receiver = createReceiver();

/** The role maps every test workspace has: what the harness's maker may grant. */
export const ROLES = {
  admin: [
    "settings.read",
    "settings.update",
    "resources.read",
    "events.read",
    "threads.read_shared",
    "drafts.approve_shared",
  ],
  member: ["settings.read", "resources.read", "campaigns.launch"],
  reviewer: ["resources.read"],
};

export function useWebhooksApi(): void {
  useMailboxesApi();
  const previous: {
    clock?: () => number;
    fetch?: Parameters<typeof setWebhookFetch>[0];
    roles?: RoleSource;
    guard?: PermissionGuard;
    recent?: RecentSignInGuard;
    resolver?: CallerResolver;
  } = {};
  beforeAll(() => {
    previous.clock = setWebhookClock(() => clock.now());
    previous.fetch = setWebhookFetch((input, init) => receiver.fetch(input, init));
    const roles = roleMaps([ROLES], [...new Set(Object.values(ROLES).flat())]);
    previous.roles = setRoleSource(() => Promise.resolve(roles));
    // The mailboxes harness installed its own guards; keys go around them as around the session's.
    previous.guard = setPermissionGuard(() => Promise.resolve());
    setPermissionGuard(withApiKeys(previous.guard));
    previous.recent = setRecentSignInGuard(() => Promise.resolve());
    setRecentSignInGuard(withApiKeysRecentSignIn(previous.recent));
    previous.resolver = setCallerResolver(() => Promise.reject(new Error("unset")));
    setCallerResolver(withApiKeysCaller(previous.resolver));
  });
  afterEach(async () => {
    receiver.reset();
    // Each test's retries are its own: none is left due for the next test's retry job.
    const database = db();
    await database.batch([database.forInstance().delete(webhookRetries)]);
  });
  afterAll(() => {
    if (previous.clock !== undefined) setWebhookClock(previous.clock);
    if (previous.fetch !== undefined) setWebhookFetch(previous.fetch);
    if (previous.roles !== undefined) setRoleSource(previous.roles);
    if (previous.guard !== undefined) setPermissionGuard(previous.guard);
    if (previous.recent !== undefined) setRecentSignInGuard(previous.recent);
    if (previous.resolver !== undefined) setCallerResolver(previous.resolver);
  });
}

export const quiet = createLogger({ correlationId: newId("cor"), sink: () => undefined });

/** The context the handler and the retry job run with, on the harness's database, clock and vault. */
export function webhookContext(): WebhookContext {
  const runtime = createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
  return {
    runtime,
    vault: vault(),
    logger: quiet,
    fetch: (input, init) => receiver.fetch(input, init),
  };
}

/** A `campaign.launched` event of the workspace, as the queue would carry it. */
export function campaignLaunched(workspaceId: Id<"ws">): EventEnvelope {
  return createEvent(
    getEvent("campaign.launched", 1),
    {
      workspaceId,
      subject: "campaign:test",
      actor: "system",
      correlationId: newId("cor"),
      causationId: null,
      payload: { campaignId: newId("cmp"), sequenceId: newId("seq") },
    },
    { now: () => clock.now() },
  );
}

/** A `tracking.classified` event of the workspace with `label`. */
export function trackingClassified(workspaceId: Id<"ws">, label: string): EventEnvelope {
  return createEvent(
    getEvent("tracking.classified", 1),
    {
      workspaceId,
      subject: "message:test",
      actor: "system",
      correlationId: newId("cor"),
      causationId: null,
      payload: {
        eventId: newId("evt"),
        messageId: newId("msg"),
        kind: "open",
        label,
        reason: "head_request",
        previous: null,
        signalsVersion: 1,
      },
    },
    { now: () => clock.now() },
  );
}

/** A `triage.completed` event of a reply read in `mailboxId`. */
export function triageCompleted(workspaceId: Id<"ws">, mailboxId: Id<"mbx">): EventEnvelope {
  return createEvent(
    getEvent("triage.completed", 1),
    {
      workspaceId,
      subject: "thread:test",
      actor: "system",
      correlationId: newId("cor"),
      causationId: null,
      payload: {
        messageId: newId("msg"),
        threadId: newId("thr"),
        mailboxId,
        contactId: null,
        companyId: null,
        intent: "interested",
        confidence: 0.9,
        source: "model",
        actions: [],
        reply: "full",
        resumeOn: null,
        followUpOn: null,
      },
    },
    { now: () => clock.now() },
  );
}

/** Runs the delivering handler for `event`, as the queue would. */
export async function deliver(event: EventEnvelope, attempts = 1) {
  const runtime = createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
  const handler = webhookDeliverer(() => Promise.resolve(webhookContext()));
  return runHandler(runtime, event, handler, attempts, quiet);
}
