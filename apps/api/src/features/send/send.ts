/**
 * The one send function (F-024): everything that sends (sequences, inbox
 * replies, the API) calls `send` with an OutboundMessage. In order:
 *
 * 1. A message already sent under the idempotency key is answered again, not
 *    sent (AC-F024-1); one being sent, or marked not sent (CR-220), says so.
 * 2. The checks (`checks.ts`): mailbox usable, domain passing, no recipient
 *    suppressed; then the template rendered and, for a first email, linted.
 *    A refusal emits `send.blocked` and stores nothing.
 * 3. A slot from the mailbox's coordinator (pacing, the bounce pause): a
 *    slot later than now answers `deferred` (retry then, with the same key,
 *    which keeps the slot); a full day answers `deferred` until its 24 hours
 *    have room again. Sequence emails come with their turn: follow-ups
 *    first, then who has waited longest (CR-201).
 *    A reply asks with priority `reply`: it keeps the spacing, takes the
 *    next slot ahead of queued cold steps (CR-049), and counts toward the
 *    daily cap without ever waiting for it (CR-200).
 * 4. The message is claimed (`sending`, `send.requested`), tracked as its
 *    controls say (F-046, `../tracking`), sent through the
 *    mailbox's adapter with its Message-ID, then stored: raw in R2 and the
 *    row `sent` with `message.sent` (AC-F024-4). A provider failure marks
 *    it `failed` (`send.failed`) and gives the slot back; so does an opt-out
 *    or bounce that landed since step 2 (CR-166), answered `blocked`; one after the
 *    hand over (`mail.outcome_unknown`) leaves it `sending`, stuck, since it
 *    may have gone out (`./stuck.ts`).
 */
import { MAIL_ERRORS } from "@ce/adapters";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  coordinatorFor,
  type MailboxCoordinator,
} from "../../objects/mailbox-coordinator/index.ts";
import type { Vault } from "../../platform/vault/index.ts";
import { assertNotSuppressed, unsubscribeLink } from "../suppression/index.ts";
import { trackOutgoing } from "../tracking/index.ts";
import { blockReasonOf, checkSendable } from "./checks.ts";
import { compose, outgoingMail } from "./compose.ts";
import { deliver, rawOf, storeRaw } from "./deliver.ts";
import { messageSent, sendBlocked, sendFailed, sendRequested } from "./events.ts";
import { openMailbox } from "./mailbox-adapter.ts";
import {
  outboundMessageSchema,
  rawKeyOf,
  rfcMessageIdOf,
  type OutboundMessage,
  type ParsedOutboundMessage,
  type SendOutcome,
} from "./model.ts";
import { mailNetwork, type MailNetwork } from "./network.ts";
import { sendingPolicy } from "./settings.ts";
import {
  claimNew,
  claimRetry,
  findByKey,
  settle,
  type ClaimFields,
  type MessageRow,
} from "./store.ts";
import { isMarkedNotSent, markedNotSent, refusalOf } from "./refusals.ts";

export interface SendContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly vault: Vault;
  /** R2, for the raw copy of every sent message. */
  readonly blobs: R2Bucket;
  readonly coordinators: DurableObjectNamespace<MailboxCoordinator>;
  /** MASTER_KEY, which signs the unsubscribe link of a cold email. */
  readonly masterKey: string | undefined;
  /** The platform's origin for unsubscribe links without an active tracking domain (T-060). */
  readonly baseUrl: string;
  readonly network?: MailNetwork;
  /** SEND_RECIPIENT_ALLOWLIST's entries: while set, no one else is mailed (CR-139). */
  readonly recipientAllowlist?: readonly string[] | null;
}

function sentOutcome(outcome: "sent" | "already_sent", row: MessageRow): SendOutcome {
  return {
    outcome,
    messageId: row.id as Id<"msg">,
    rfcMessageId: row.rfcMessageId,
    sentAt: row.sentAt ?? row.updatedAt,
    providerThreadId: row.providerThreadId,
  };
}

async function blocked(
  context: SendContext,
  message: ParsedOutboundMessage,
  error: unknown,
): Promise<SendOutcome> {
  const block = blockReasonOf(error);
  if (block === null) throw error;
  const { runtime, logger } = context;
  const uow = runtime.db.forWorkspace(message.workspaceId).unitOfWork();
  uow.emit(sendBlocked(runtime, message, block.reason, block.error.code));
  await uow.commit();
  logger.info("send blocked", {
    mailboxId: message.mailboxId,
    reason: block.reason,
    code: block.error.code,
  });
  return {
    outcome: "blocked",
    reason: block.reason,
    code: block.error.code,
    details: block.error.details,
  };
}

const SLOT_REFUSALS = {
  paused: "mailbox_paused",
  stopped: "mailbox_stopped",
  reconnect_needed: "reconnect_needed",
} as const;

/** Sends one message, or says why not; see the module comment for the order. */
export async function send(context: SendContext, input: OutboundMessage): Promise<SendOutcome> {
  const message = parseWith(outboundMessageSchema, input, { source: "outbound message" });
  const { runtime, logger } = context;
  const existing = await findByKey(runtime.db, message.workspaceId, message.idempotencyKey);
  if (existing?.status === "sent") return sentOutcome("already_sent", existing);
  if (existing?.status === "sending")
    return { outcome: "in_progress", messageId: existing.id as Id<"msg"> };
  if (existing !== null && isMarkedNotSent(existing, message.askedAt))
    return markedNotSent(existing);

  const messageId = (existing?.id as Id<"msg"> | undefined) ?? runtime.newId("msg");
  let prepared;
  try {
    const mailbox = await checkSendable(runtime, logger, message, context.recipientAllowlist);
    const policy = await sendingPolicy(runtime, logger, message.workspaceId);
    const composed = await compose(runtime.db, message, policy.lint, () =>
      unsubscribeLink({
        masterKey: context.masterKey,
        baseUrl: context.baseUrl,
        db: runtime.db,
        logger,
        workspaceId: message.workspaceId,
        recipient: message.to[0]?.address ?? "",
        messageId,
      }),
    );
    prepared = { mailbox, policy, composed };
  } catch (error) {
    return await blocked(context, message, error);
  }

  const coordinator = coordinatorFor(context.coordinators, message.mailboxId);
  // One coordinator per mailbox, and a mailbox is in one workspace: the key alone is unique.
  const key = message.idempotencyKey;
  const slot = await coordinator.reserveSlot({
    mailboxId: message.mailboxId,
    workspaceId: message.workspaceId,
    key,
    policy: prepared.policy.pacing,
    priority: message.purpose,
    ...(message.turn === undefined ? {} : { turn: message.turn }),
  });
  if (!slot.ok && "retryAt" in slot)
    return { outcome: "deferred", retryAt: slot.retryAt, reason: slot.reason };
  if (!slot.ok) {
    const reason = SLOT_REFUSALS[slot.reason];
    const uow = runtime.db.forWorkspace(message.workspaceId).unitOfWork();
    uow.emit(sendBlocked(runtime, message, reason, `mailbox.${slot.reason}`));
    await uow.commit();
    return { outcome: "blocked", reason, code: `mailbox.${slot.reason}`, details: {} };
  }
  if (slot.at > runtime.now()) return { outcome: "deferred", retryAt: slot.at, reason: "slot" };

  const { mailbox, composed } = prepared;
  const rfcMessageId = existing?.rfcMessageId ?? rfcMessageIdOf(messageId, mailbox.address);
  const attempt = (existing?.attempts ?? 0) + 1;
  const fields: ClaimFields = {
    mailboxId: message.mailboxId,
    purpose: message.purpose,
    idempotencyKey: message.idempotencyKey,
    rfcMessageId,
    inReplyTo: message.thread?.inReplyTo ?? null,
    references: message.thread?.references ?? [],
    threadId: message.thread?.threadId ?? null,
    templateId: composed.templateId,
    subject: composed.subject,
    fromAddress: mailbox.address,
    addresses: {
      to: message.to.map((entry) => entry.address),
      cc: message.cc.map((entry) => entry.address),
    },
    requestedBy: message.actor,
  };
  const requested = sendRequested(runtime, message, messageId, attempt);
  const claimed =
    existing === null
      ? await claimNew(context, message.workspaceId, messageId, fields, requested)
      : await claimRetry(context, existing, fields, requested);
  if (!claimed) return { outcome: "in_progress", messageId };

  const composedMail = await outgoingMail(message, {
    messageId,
    rfcMessageId,
    from: { address: mailbox.address, name: mailbox.displayName },
    composed,
    masterKey: context.masterKey,
    baseUrl: context.baseUrl,
    db: runtime.db,
    logger,
  });
  // The rewrite step (F-046): links and the open image, as the email's tracking controls say.
  const mail = await trackOutgoing(
    context,
    { ...message, messageId, recipient: message.to[0]?.address ?? "" },
    composedMail,
  );
  const row = { workspaceId: message.workspaceId, id: messageId };
  const opened = await openMailbox(
    {
      db: runtime.db,
      vault: context.vault,
      coordinators: context.coordinators,
      network: context.network ?? mailNetwork(),
      now: runtime.now,
      correlationId: message.correlationId,
    },
    {
      id: message.mailboxId,
      workspaceId: message.workspaceId,
      address: mailbox.address,
      provider: mailbox.provider,
    },
  ).catch((error: unknown) => ({ error }));
  let receipt;
  try {
    if ("error" in opened) throw opened.error;
    // Waiting for the slot and the mailbox takes time: an opt-out since the checks still counts (CR-166).
    for (const { address } of [...message.to, ...message.cc])
      await assertNotSuppressed(runtime.db, address, message.workspaceId);
    receipt = await deliver(opened, mail, logger);
  } catch (error) {
    const failure = toAppError(error);
    if (failure.code === MAIL_ERRORS.outcomeUnknown.code) {
      // It may have gone out: left `sending` (and its slot spent) for the
      // Sent-folder check or a person, never sent again (CR-139).
      logger.warn("send outcome unknown", { messageId, attempt });
      return { outcome: "in_progress", messageId };
    }
    const retryable = failure.kind === "retryable";
    await settle(
      context,
      row,
      { status: "failed", failureCode: failure.code },
      sendFailed(runtime, message, { messageId, code: failure.code, retryable, attempt }),
    );
    await coordinator.releaseSlot({ key });
    logger.warn("send failed", { messageId, code: failure.code, kind: failure.kind, attempt });
    const { code, details } = failure;
    const reason = refusalOf(failure);
    if (reason !== null) return { outcome: "blocked", reason, code, details };
    return { outcome: "failed", messageId, code, retryable };
  } finally {
    if (!("error" in opened)) await opened.adapter.close();
  }

  const rawKey = await storeRaw(
    context.blobs,
    rawKeyOf(message.workspaceId, messageId),
    rawOf(mail, receipt),
    logger,
  );
  const sentAt = Date.parse(receipt.sentAt);
  await settle(
    context,
    row,
    {
      status: "sent",
      providerMessageId: receipt.providerMessageId,
      providerThreadId: receipt.providerThreadId,
      rawKey,
      sentAt,
      failureCode: null,
    },
    messageSent(runtime, message, messageId),
  );
  logger.info("message sent", {
    messageId,
    mailboxId: message.mailboxId,
    purpose: message.purpose,
    attempt,
  });
  return {
    outcome: "sent",
    messageId,
    rfcMessageId,
    sentAt,
    providerThreadId: receipt.providerThreadId,
  };
}
