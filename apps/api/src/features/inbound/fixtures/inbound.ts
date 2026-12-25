/**
 * The inbound sync's Workers test harness, on the send interface's (local
 * D1 and R2, a fake clock, recording queues, a random MASTER_KEY, the fake
 * Gmail and the fake SMTP and IMAP servers from @ce/testing in place of the
 * network): mailboxes connected and read once (so their position is the
 * connect moment), cold emails sent through `send`, reads through the
 * mailbox's coordinator, and the queued events delivered to the Worker's
 * handlers. Fake values only; no real mail host is reached.
 */
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import type { MimeParty } from "@ce/testing/fixtures/mime";
import {
  asc,
  eq,
  mailboxes,
  outboxEvents,
  providerApps,
  threadParticipants,
  threads,
  type Row,
} from "@ce/db";
import { env } from "cloudflare:workers";
import { deliver } from "../../../events/fixtures/messages.ts";
import { handlers } from "../../../events/handlers/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { coordinatorFor } from "../../../objects/mailbox-coordinator/client.ts";
import { logs, runtime } from "../../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import {
  clock,
  coldEmail,
  db,
  gmail,
  gmailMailbox,
  messageRow,
  messageRows,
  prospect,
  queues,
  sendContext,
  servers,
  smtpMailbox,
  type TestMailbox,
} from "../../send/fixtures/send.ts";
import { send, type OutboundMessage } from "../../send/index.ts";
import { outreachDirectory } from "../directory.ts";
import type { IngestContext } from "../ingest.ts";

export {
  clock,
  db,
  gmail,
  logs,
  messageRow,
  messageRows,
  prospect,
  queues,
  servers,
  type TestMailbox,
};
export { provisionedWorkspace, useSend as useInbound } from "../../send/fixtures/send.ts";

export interface ReadableMailbox extends TestMailbox {
  readonly stub: ReturnType<typeof coordinatorFor>;
  readonly me: MimeParty;
  /** Reads the mailbox now through its coordinator, as a push or a connect does. */
  read(): Promise<void>;
}

function readable(mailbox: TestMailbox): ReadableMailbox {
  const stub = coordinatorFor(env.MAILBOX_COORDINATOR, mailbox.mailboxId);
  return {
    ...mailbox,
    stub,
    me: { name: "Sam Rivera", address: mailbox.address },
    async read() {
      await stub.syncNow({ correlationId: newId("cor") });
    },
  };
}

/** An SMTP and IMAP mailbox, its sync started and its position kept at connect. */
export async function connectedSmtp(workspaceId: Id<"ws">): Promise<ReadableMailbox> {
  const mailbox = readable(await smtpMailbox(workspaceId));
  await mailbox.stub.startSync({ mailboxId: mailbox.mailboxId, workspaceId });
  await mailbox.read();
  return mailbox;
}

/** A Gmail mailbox (polled, or pushing when `push` names a Pub/Sub topic), read once. */
export async function connectedGmail(
  workspaceId: Id<"ws">,
  options: { push?: string } = {},
): Promise<ReadableMailbox> {
  const mailbox = readable(await gmailMailbox(workspaceId));
  if (options.push !== undefined) {
    const app = await appOf(mailbox);
    if (app === null) throw new Error("the Gmail mailbox has no provider app");
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(providerApps, { pubsubTopic: options.push }, eq(providerApps.id, app)),
    ]);
  }
  await mailbox.read();
  return mailbox;
}

async function appOf(mailbox: TestMailbox): Promise<string | null> {
  const [row] = await db()
    .forWorkspace(mailbox.workspaceId)
    .select(mailboxes, { where: eq(mailboxes.id, mailbox.mailboxId), limit: 1 });
  return row?.providerAppId ?? null;
}

export interface SentCold {
  readonly messageId: Id<"msg">;
  readonly rfcMessageId: string;
  readonly subject: string;
  readonly to: MimeParty;
}

/** A cold first email from the mailbox to a new prospect, sent through `send`. */
export async function sendCold(
  mailbox: TestMailbox,
  overrides: Partial<OutboundMessage> = {},
): Promise<SentCold> {
  const to = { name: "Priya Shah", address: prospect() };
  const message = coldEmail(mailbox, {
    to: [{ address: to.address, name: to.name }],
    ...overrides,
  });
  let outcome = await send(sendContext(), message);
  // The mailbox's pacing spaces sends: wait for the slot, then send under the same key.
  if (outcome.outcome === "deferred") {
    clock.set(outcome.retryAt);
    outcome = await send(sendContext(), message);
  }
  if (outcome.outcome !== "sent")
    throw new Error(`the cold email was not sent: ${outcome.outcome}`);
  const row = await messageRow(mailbox.workspaceId, outcome.messageId);
  if (row === undefined) throw new Error("the sent message has no row");
  return { messageId: outcome.messageId, rfcMessageId: row.rfcMessageId, subject: row.subject, to };
}

/** What `ingest` runs with for the mailbox, outside its coordinator. */
export function ingestContext(mailbox: ReadableMailbox): IngestContext {
  return {
    runtime: runtime(),
    logger: createLogger({ correlationId: newId("cor"), sink: (_level, line) => logs.push(line) }),
    workspaceId: mailbox.workspaceId,
    mailboxId: mailbox.mailboxId,
    correlationId: newId("cor"),
    causationId: null,
    blobs: env.BLOBS,
    mailboxAddress: mailbox.address,
    directory: outreachDirectory,
  };
}

/** The event runtime the queue consumer runs the Worker's handlers with. */
export function consumer() {
  return createEventRuntime(env, {
    now: () => clock.now(),
    producers: queues.producers,
    handlers,
    logSink: (_level, line) => logs.push(line),
  });
}

const delivered = new Set<string>();

/** An outbox row as its queue carries it. */
export function eventOf(row: Row<typeof outboxEvents>) {
  const { id, type, version, occurredAt, workspaceId, subject, actor } = row;
  const { correlationId, causationId } = row;
  const payload = row.payload as Record<string, unknown>;
  return {
    id,
    type,
    version,
    occurredAt,
    workspaceId,
    subject,
    actor,
    correlationId,
    causationId,
    payload,
  };
}

/** Delivers the workspace's events of these types to the Worker's handlers, once each. */
export async function runHandlers(workspaceId: Id<"ws">, types: readonly string[]) {
  const runtime = consumer();
  const due = (await eventsOfType(workspaceId, types))
    .map(eventOf)
    .filter(({ id }) => !delivered.has(id));
  for (const event of due) {
    delivered.add(event.id);
    await deliver(runtime, event);
  }
  return due;
}

/** The workspace's outbox events of these types, oldest first. */
export async function eventsOfType(workspaceId: Id<"ws">, types: readonly string[]) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
  return rows.filter((row) => types.includes(row.type));
}

export async function threadRows(workspaceId: Id<"ws">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(threads, { orderBy: [asc(threads.createdAt), asc(threads.id)] });
}

export async function participantsOf(workspaceId: Id<"ws">, threadId: string) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(threadParticipants, { where: eq(threadParticipants.threadId, threadId) });
  return rows.map((row) => [row.address, row.role]).sort();
}

/** The workspace's inbound (or synced) rows: everything the sync stored. */
export async function syncedRows(workspaceId: Id<"ws">) {
  const rows = await messageRows(workspaceId);
  return rows.filter((row) => row.idempotencyKey?.startsWith("sync:") === true);
}

/** Moves the clock on and answers the time, for messages that arrive later. */
export function later(ms = 60_000): number {
  clock.advance(ms);
  return clock.now();
}
