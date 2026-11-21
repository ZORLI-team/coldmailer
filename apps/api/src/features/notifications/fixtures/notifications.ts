/**
 * The notifications' Workers test harness: T-015's webhooks harness (setup
 * against the fake BuildBase through the global fetch, workspaces
 * provisioned by signed webhooks), a team with mailboxes recorded in the
 * ownership table, events made as their features make them, and the
 * notification handlers run with dependencies built from the harness's
 * environment, a fake Slack webhook and the harness's clock. Nothing leaves
 * for BuildBase, Slack or anywhere else. Fake values only.
 */
import { createFakeSlack, type FakeSlack } from "@ce/adapters/integrations/slack/fixtures";
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import {
  asc,
  eq,
  mailboxes,
  outboxEvents,
  providerApps,
  sendingDomains,
  threads,
  type ResourceScope,
} from "@ce/db";
import type { FakeUser, SentNotification } from "@ce/testing/buildbase";
import { DEMO_ROLE_PERMISSIONS, seedWorkspace } from "@ce/testing/seed";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { recordingQueues } from "../../../events/fixtures/queues.ts";
import type { EventHandler } from "../../../events/registry.ts";
import { runHandler, type HandlerOutcome } from "../../../events/run-handler.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import {
  useWebhooksApi,
  type WebhooksApi,
} from "../../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { database, mailboxOf } from "../../inbox/fixtures/inbox.ts";
import { storedWorkspace } from "../../../platform/provisioning/index.ts";
import { notifyDepsFor, type NotifyDepsSource } from "../deps.ts";

export { database, mailboxOf };
export type { FakeUser };

export interface NotificationsHarness {
  readonly api: WebhooksApi;
  readonly slack: FakeSlack;
  /** Makes the n-th notification sent from now (1 is the next) fail as if BuildBase were down; null stops it. */
  failNthSend(n: number | null): void;
  /** Dependencies as the Worker builds them, on the harness's environment and fakes. */
  readonly deps: NotifyDepsSource;
}

export function useNotifications(): NotificationsHarness {
  const api = useWebhooksApi();
  let sends = 0;
  let failAt: number | null = null;
  const harness: NotificationsHarness = {
    api,
    slack: createFakeSlack(),
    failNthSend(n) {
      failAt = n === null ? null : sends + n;
    },
    deps: (logger) =>
      Promise.resolve(
        notifyDepsFor(api.workerEnv, logger, {
          now: () => api.clock.now(),
          slackFetch: harness.slack.fetch,
          buildBaseFetch: (input, init) => {
            const request = new Request(input, init);
            if (request.url.endsWith("/notifications/send")) {
              sends += 1;
              if (sends === failAt)
                return Promise.reject(new TypeError("BuildBase is not answering"));
            }
            return fetch(request);
          },
        }),
      ),
  };
  return harness;
}

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });

/** An event as its feature commits it. */
export function eventOf(
  type: string,
  workspaceId: Id<"ws"> | null,
  subject: string,
  payload: Record<string, unknown>,
): EventEnvelope {
  return createEvent(getEvent(type), {
    workspaceId,
    subject,
    actor: "test",
    correlationId: newId("cor"),
    causationId: null,
    payload,
  });
}

/** Runs one handler for one event as the queue consumer would, on the given try. */
export async function handle(
  handler: EventHandler,
  event: EventEnvelope,
  attempts = 1,
): Promise<HandlerOutcome> {
  const runtime = createEventRuntime(env, { producers: recordingQueues().producers });
  return await runHandler(runtime, event, handler, attempts, logger);
}

/** The `notification.sent` events of the workspace (or the instance), oldest first. */
export async function sentEvents(workspaceId: Id<"ws"> | null) {
  const db = database();
  const repository = workspaceId === null ? db.forInstance() : db.forWorkspace(workspaceId);
  const rows = await repository.select(outboxEvents, {
    where: eq(outboxEvents.type, "notification.sent"),
    orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)],
  });
  const payload = z.record(z.string(), z.unknown());
  return rows.map((row) => ({ ...row, payload: payload.parse(row.payload) }));
}

/** What the fake BuildBase was asked to send for the workspace, in order. */
export function notificationsIn(
  api: WebhooksApi,
  buildBaseWorkspaceId: string,
): SentNotification[] {
  return api.fake.state.notifications.filter((sent) => sent.workspaceId === buildBaseWorkspaceId);
}

/** A thread in the mailbox, with the subject a message named. */
export async function threadIn(
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  subject = "Invoices",
): Promise<Id<"thr">> {
  const id = newId("thr");
  const db = database();
  const now = Date.now();
  await db.batch([
    db.forWorkspace(workspaceId).insert(threads, {
      id,
      mailboxId,
      originMessageId: newId("msg"),
      startedBy: "us",
      subject,
      subjectKey: subject.toLowerCase(),
      providerThreadId: null,
      contactId: null,
      companyId: null,
      lastMessageAt: now,
      lastInboundAt: now,
    }),
  ]);
  return id;
}

export async function domainIn(workspaceId: Id<"ws">, domain: string, addedBy: string) {
  const id = newId("dom");
  const db = database();
  await db.batch([
    db.forWorkspace(workspaceId).insert(sendingDomains, {
      id,
      domain,
      dkimSelector: null,
      status: "failing",
      checks: null,
      checkedAt: null,
      failingSince: null,
      addedBy,
    }),
  ]);
  return id;
}

export async function providerAppIn(workspaceId: Id<"ws"> | null, name: string, by: string) {
  const id = newId("app");
  const db = database();
  const repository = workspaceId === null ? db.forInstance() : db.forWorkspace(workspaceId);
  await db.batch([
    repository.insert(providerApps, {
      id,
      provider: "google",
      name,
      clientId: `client-${crypto.randomUUID()}`,
      audience: "internal",
      publishingStatus: null,
      tenantId: null,
      pubsubTopic: null,
      secretExpiresAt: null,
      createdBy: by,
      updatedBy: by,
    }),
  ]);
  return id;
}

/**
 * A workspace provisioned by its signed webhook, whose roles hold the keys
 * of docs/permissions.md: its owner, an admin, a member and a colleague
 * (editors) and a reviewer (viewer); and one mailbox per sharing, owned by
 * the member.
 */
export async function teamWithMailboxes(api: WebhooksApi, scopes: ResourceScope[] = ["personal"]) {
  const tag = crypto.randomUUID();
  const seeded = seedWorkspace(api.fake, {
    name: `Notifications ${tag}`,
    owner: { email: `owner-${tag}@example.com` },
    members: [
      { email: `admin-${tag}@example.com`, role: "admin" },
      { email: `member-${tag}@example.com`, role: "editor" },
      { email: `colleague-${tag}@example.com`, role: "editor" },
      { email: `reviewer-${tag}@example.com`, role: "viewer" },
    ],
    permissions: DEMO_ROLE_PERMISSIONS,
  });
  await api.send("workspace.created", { workspace: seeded.workspace });
  const stored = await storedWorkspace(database(), seeded.workspace._id);
  if (stored === null) throw new Error("not provisioned");
  const [, admin, member, colleague, reviewer] = [...seeded.members.values()];
  if (!admin || !member || !colleague || !reviewer) throw new Error("seed failed");
  const sessions = new Map<string, string>();
  const as = async (user: FakeUser, path: string, init: RequestInit = {}) => {
    const session = sessions.get(user._id) ?? (await api.signIn(user)).sessionId;
    sessions.set(user._id, session);
    return await api.call(path, session, {
      ...init,
      workspace: seeded.workspace._id,
      headers: { "Content-Type": "application/json" },
    });
  };
  const workspaceId: Id<"ws"> = stored.workspaceId;
  const boxes = [];
  for (const scope of scopes) boxes.push(await mailboxOf(workspaceId, member, scope));
  return { seeded, workspaceId, admin, member, colleague, reviewer, as, boxes };
}

/** A mailbox with no owner on record (no ownership row). */
export async function unownedMailbox(workspaceId: Id<"ws">): Promise<Id<"mbx">> {
  const id = newId("mbx");
  const db = database();
  await db.batch([
    db.forWorkspace(workspaceId).insert(mailboxes, {
      id,
      address: `team-${crypto.randomUUID().slice(0, 6)}@trybrightside.co`,
      displayName: "Team",
      provider: "smtp",
      providerAppId: null,
      providerAppScope: null,
      connectedBy: "nobody",
      connectedAt: Date.now(),
    }),
  ]);
  return id;
}
