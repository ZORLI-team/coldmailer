/**
 * The inbound sync's event handlers (F-025), registered in
 * `src/events/handlers/index.ts`. Each is idempotent: the runtime records it
 * in processed_events with its writes, and what it asks of a coordinator
 * (a read, a bounce) changes nothing the second time.
 *
 * - `mail.notification_received` (a verified Gmail push): the mailbox's
 *   coordinator reads it now, from its stored position.
 * - `mailbox.connected`: the coordinator starts the mailbox's sync schedule
 *   (SMTP and IMAP mailboxes have no token tracking that would) and reads at
 *   once, which keeps the position at connect: no history is read.
 * - `message.sent`: the sent message is put in its thread (a reply joins its
 *   thread, a first email opens one), so replies, the known-contact rule and
 *   the inbox find it.
 * - `bounce.detected` (hard): the address is suppressed in every workspace
 *   and the bounce counts against the mailbox's bounce rate (AC-F025-3).
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, isId, newId, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, eq, isNull, messages, threads, type ScopedRepository } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import {
  coordinatorFor,
  type CoordinatorBindings,
} from "../../objects/mailbox-coordinator/client.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { knownParty } from "./directory.ts";
import { matchThread, type ThreadMatch } from "./match.ts";
import { planThread } from "./plan.ts";

export const INBOUND_HANDLERS = Object.freeze({
  pushRead: "inbound.push_read",
  syncStarted: "inbound.sync_started",
  sentThreaded: "inbound.sent_threaded",
  bounceRecorded: "inbound.bounce_recorded",
});

/**
 * The payload fields each handler reads. The consumer has already checked
 * the whole payload against the catalog; these read what is needed, typed.
 */
const mailboxPayload = z.object({ mailboxId: idSchema("mbx") });
const sentPayload = z.object({ messageId: idSchema("msg") });
const bouncePayload = z.object({
  mailboxId: idSchema("mbx"),
  bouncedMessageId: idSchema("msg"),
  kind: z.enum(["hard", "soft"]),
  recipientHash: z.string().regex(/^[0-9a-f]{64}$/),
});

type HandlerBindings = CoordinatorBindings & Parameters<typeof createEventRuntime>[0];

/** The event's ids as a coordinator call's cause (CL-EVENT-04). */
function causeOf(event: EventEnvelope) {
  const correlationId: Id<"cor"> = isId(event.correlationId, "cor")
    ? event.correlationId
    : newId("cor");
  return { correlationId, causationId: event.id };
}

function workspaceOf(event: EventEnvelope): Id<"ws"> {
  return parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" });
}

export function pushReader(): EventHandler {
  return Object.freeze({
    name: INBOUND_HANDLERS.pushRead,
    async handle(event: EventEnvelope) {
      const { mailboxId } = parseWith(mailboxPayload, event.payload, {
        source: "mail.notification_received payload",
      });
      const env = await workerEnv();
      await coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId).syncNow(causeOf(event));
    },
  } satisfies EventHandler);
}

export function syncStarter(): EventHandler {
  return Object.freeze({
    name: INBOUND_HANDLERS.syncStarted,
    async handle(event: EventEnvelope) {
      const { mailboxId } = parseWith(mailboxPayload, event.payload, {
        source: "mailbox.connected payload",
      });
      const env = await workerEnv();
      const stub = coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId);
      await stub.startSync({ mailboxId, workspaceId: workspaceOf(event) });
      await stub.syncNow(causeOf(event));
    },
  } satisfies EventHandler);
}

/** The thread a reply was written in: it joins it as any message does, so the account hears of it (CR-186). */
async function ownThread(
  workspace: ScopedRepository,
  threadId: string,
): Promise<ThreadMatch | null> {
  const [thread] = await workspace.select(threads, { where: eq(threads.id, threadId), limit: 1 });
  return thread === undefined ? null : { kind: "thread", thread, rule: "references" };
}

async function threadSent(event: EventEnvelope, context: HandlerContext): Promise<void> {
  const { messageId } = parseWith(sentPayload, event.payload, {
    source: "message.sent payload",
  });
  const workspace = context.repository;
  const [row] = await workspace.select(messages, { where: eq(messages.id, messageId), limit: 1 });
  if (row === undefined) return;
  const mailboxId = row.mailboxId as Id<"mbx">;
  const to = row.addresses.to.map((address) => address.toLowerCase());
  const cc = row.addresses.cc.map((address) => address.toLowerCase());
  const placed =
    row.threadId === null
      ? await matchThread(workspace, {
          mailboxId,
          references: [
            ...(row.inReplyTo === null ? [] : [row.inReplyTo]),
            ...[...row.references].reverse(),
          ],
          providerThreadId: row.providerThreadId,
          subjectKey: "",
          counterparts: [],
        })
      : { match: await ownThread(workspace, row.threadId) };
  const [recipient] = to;
  const known =
    placed.match === null && recipient !== undefined
      ? await knownParty(workspace, recipient)
      : null;
  const mailboxAddress = row.fromAddress.toLowerCase();
  const plan = await planThread(
    { workspace, mailboxId, mailboxAddress },
    {
      id: messageId,
      direction: "outbound",
      subject: row.subject,
      providerThreadId: row.providerThreadId,
      at: row.sentAt ?? row.updatedAt,
      from: mailboxAddress,
      to,
      cc,
    },
    placed.match,
    known,
  );
  for (const query of plan.queries) context.add(query);
  context.add(
    workspace.update(
      messages,
      { threadId: plan.threadId },
      and(eq(messages.id, messageId), isNull(messages.threadId)),
    ),
  );
  context.emit(
    context.followUp("thread.matched", {
      subject: `thread:${plan.threadId}`,
      payload: {
        threadId: plan.threadId,
        messageId,
        mailboxId,
        rule: plan.rule,
        contactId: plan.contactId,
        companyId: plan.companyId,
      },
    }),
  );
}

export function sentThreader(): EventHandler {
  return Object.freeze({
    name: INBOUND_HANDLERS.sentThreaded,
    handle: threadSent,
  } satisfies EventHandler);
}

/** The runtime the bounce handler writes the instance-wide suppression with. */
function suppressionRuntime(env: HandlerBindings): EventRuntime {
  const overrides = coordinatorOverrides();
  return createEventRuntime(env, {
    ...overrides.runtime,
    ...(overrides.now === undefined ? {} : { now: overrides.now }),
  });
}

export function bounceRecorder(): EventHandler {
  return Object.freeze({
    name: INBOUND_HANDLERS.bounceRecorded,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(bouncePayload, event.payload, {
        source: "bounce.detected payload",
      });
      if (payload.kind !== "hard") return;
      const workspaceId = workspaceOf(event);
      // Loaded on first use: these features import the event runtime, which
      // imports this registry, so static imports would be circular.
      const { addressHashSchema, suppress } = await import("../suppression/index.ts");
      const { mailboxPacing } = await import("../send/index.ts");
      const env = await workerEnv();
      const runtime = suppressionRuntime(env);
      const cause = causeOf(event);
      await suppress(
        { runtime, logger: context.logger },
        {
          workspaceId,
          addressHash: parseWith(addressHashSchema, payload.recipientHash, {
            source: "bounce.detected recipient",
          }),
          reason: "bounced",
          contactId: null,
          unsubscribe: null,
          actor: null,
          ...cause,
        },
      );
      const [bounced] = await context.repository.select(messages, {
        where: eq(messages.id, payload.bouncedMessageId),
        limit: 1,
      });
      if (bounced?.idempotencyKey == null) return;
      const { mailboxId } = payload;
      const policy = await mailboxPacing(runtime, context.logger, workspaceId, mailboxId);
      await coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId).recordBounce({
        mailboxId,
        workspaceId,
        key: bounced.idempotencyKey,
        policy,
        ...cause,
      });
    },
  } satisfies EventHandler);
}
