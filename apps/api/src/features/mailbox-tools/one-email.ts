/**
 * Sending one email that is not outreach (CR-163, CR-252): a test to the
 * member, or a placement test to their own mailboxes. It is not stored as a
 * message, opens no thread, counts in no result, carries no unsubscribe link
 * and no tracking. It is still an email from the mailbox: it takes a slot
 * under the mailbox's daily cap and spacing, a paused mailbox sends none,
 * and the recipient allowlist and the suppression list hold.
 */
import { MAIL_ERRORS, type OutgoingMail } from "@ce/adapters";
import { AppError, isAppError, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { checkSendable } from "../send/checks.ts";
import { compose } from "../send/compose.ts";
import { deliver } from "../send/deliver.ts";
import {
  outboundMessageSchema,
  sendingPolicy,
  type OutboundMessage,
  type SendContext,
} from "../send/index.ts";
import { openMailbox } from "../send/mailbox-adapter.ts";
import { rfcMessageIdOf } from "../send/model.ts";
import { mailNetwork } from "../send/network.ts";
import type { Member } from "./access.ts";
import { MAILBOX_TOOL_ERRORS } from "./errors.ts";
import type { TestContent } from "./test-content.ts";

/** A test unsubscribes nobody, so its footer shows where the link goes (CR-164). */
const NO_UNSUBSCRIBE_LINK = "[unsubscribe link]";

export interface OneEmail {
  readonly mailboxId: Id<"mbx">;
  /** Who gets it, in one email; the caller makes sure each is the member's own. */
  readonly to: readonly string[];
  readonly content: TestContent;
  readonly subjectPrefix: string;
}

export interface OneEmailSent {
  readonly from: string;
  readonly subject: string;
  readonly text: string;
  /** The Message-ID it went out with, with its angle brackets. */
  readonly rfcMessageId: string;
}

/** Takes the mailbox's next slot if it is free now; otherwise gives it back and says when. */
async function takeSlot(context: SendContext, member: Member, mailboxId: Id<"mbx">, key: string) {
  const { runtime, logger } = context;
  const coordinator = coordinatorFor(context.coordinators, mailboxId);
  const { pacing } = await sendingPolicy(runtime, logger, member.workspaceId);
  const slot = await coordinator.reserveSlot({
    mailboxId,
    workspaceId: member.workspaceId,
    key,
    policy: pacing,
    priority: "reply",
  });
  if (slot.ok && slot.at <= runtime.now()) return coordinator;
  if (slot.ok) await coordinator.releaseSlot({ key });
  if (slot.ok || "retryAt" in slot)
    throw new AppError(MAILBOX_TOOL_ERRORS.wait, {
      details: { retryAt: new Date(slot.ok ? slot.at : slot.retryAt).toISOString() },
    });
  throw new AppError(MAILBOX_TOOL_ERRORS.mailboxPaused, { details: { reason: slot.reason } });
}

/** Sends it if the mailbox may send now; answers what was sent. */
export async function sendOneEmail(
  context: SendContext,
  member: Member,
  input: OneEmail,
  correlationId: Id<"cor">,
): Promise<OneEmailSent> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const { mailboxId, content } = input;
  const messageId = runtime.newId("msg");
  const key = `test:${messageId}`;
  const outbound: OutboundMessage = {
    workspaceId: member.workspaceId,
    mailboxId,
    idempotencyKey: key,
    // Checked and paced as a reply: any connected mailbox on a passing domain, read by the member.
    purpose: "reply",
    firstEmail: content.firstEmail,
    to: input.to.map((address) => ({ address })),
    template: { kind: "inline", subject: content.subject, body: content.body },
    values: content.values,
    thread: { inReplyTo: null, references: [], providerThreadId: null },
    footer: content.footer,
    senderUserId: member.userId,
    actor: member.userId,
    correlationId,
  };
  const message = parseWith(outboundMessageSchema, outbound, { source: "test email" });
  // The recipient allowlist, the mailbox, its domain and the suppression list, as every send.
  const mailbox = await checkSendable(runtime, logger, message, context.recipientAllowlist);
  const { lint } = await sendingPolicy(runtime, logger, member.workspaceId);
  const composed = await compose(db, message, lint, () => Promise.resolve(NO_UNSUBSCRIBE_LINK));
  const mail: OutgoingMail = {
    messageId: rfcMessageIdOf(messageId, mailbox.address),
    from: { address: mailbox.address, name: mailbox.displayName },
    to: message.to,
    cc: [],
    subject: `${input.subjectPrefix}${composed.subject}`,
    text: composed.text,
    html: null,
    headers: {},
    inReplyTo: null,
    references: [],
    providerThreadId: null,
  };

  const coordinator = await takeSlot(context, member, mailboxId, key);
  try {
    const opened = await openMailbox(
      {
        db,
        vault: context.vault,
        coordinators: context.coordinators,
        network: context.network ?? mailNetwork(),
        now: runtime.now,
        correlationId,
      },
      {
        id: mailboxId,
        workspaceId: member.workspaceId,
        address: mailbox.address,
        provider: mailbox.provider,
      },
    );
    try {
      await deliver(opened, mail, logger);
    } finally {
      await opened.adapter.close();
    }
  } catch (error) {
    // A slot is given back only when the mail did not leave; after the hand over it may have.
    if (!isAppError(error) || error.code !== MAIL_ERRORS.outcomeUnknown.code)
      await coordinator.releaseSlot({ key });
    logger.warn("test email not sent", { mailboxId, code: toAppError(error).code });
    throw error;
  }
  return {
    from: mailbox.address,
    subject: mail.subject,
    text: composed.text,
    rfcMessageId: mail.messageId,
  };
}
