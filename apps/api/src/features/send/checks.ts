/**
 * What must be true before a message may go (docs/REFERENCE.md, Onboarding
 * order; CR-041, CR-046, CR-048), in this order:
 *
 * 1. the mailbox may send at all (`usableMailbox`: workspace active, mailbox
 *    connected and `active`);
 * 2. its domain lets it (`sendingAllowed`: all four DNS checks pass; for
 *    cold email, not the main domain and within MAX_MAILBOXES_PER_DOMAIN);
 * 3. no recipient is on the account-wide suppression list (`assertNotSuppressed`).
 *
 * Before them all, a server with a recipient allowlist mails no one else
 * (`allowlist.ts`, CR-139).
 *
 * A refusal from any of these, or from rendering and the lint, becomes a
 * `send.blocked` reason; any other error is not a block and is thrown.
 */
import { isAppError, type AppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { TEMPLATE_ERRORS } from "@ce/core/templates";
import type { EventRuntime } from "../../events/runtime.ts";
// The errors come from their own files: REASONS reads them as this file loads,
// which an import cycle through the features' index files can do too early.
import { DOMAIN_ERRORS } from "../domains/errors.ts";
import { domainSettings, sendingAllowed } from "../domains/index.ts";
import { MAILBOX_ERRORS } from "../mailboxes/errors.ts";
import { usableMailbox } from "../mailboxes/index.ts";
import { SUPPRESSION_ERRORS } from "../suppression/errors.ts";
import { assertNotSuppressed } from "../suppression/index.ts";
import { assertRecipientsAllowed } from "./allowlist.ts";
import { SEND_ERRORS } from "./errors.ts";
import type { ParsedOutboundMessage, SendBlockReason } from "./model.ts";

const REASONS: Readonly<Record<string, SendBlockReason>> = Object.freeze({
  [MAILBOX_ERRORS.workspaceInactive.code]: "mailbox_unusable",
  [MAILBOX_ERRORS.notUsable.code]: "mailbox_unusable",
  [DOMAIN_ERRORS.notAdded.code]: "domain_not_added",
  [DOMAIN_ERRORS.notPassing.code]: "domain_failing",
  [DOMAIN_ERRORS.mainDomain.code]: "main_domain",
  [DOMAIN_ERRORS.tooManyMailboxes.code]: "too_many_mailboxes",
  [SUPPRESSION_ERRORS.suppressed.code]: "suppressed",
  [TEMPLATE_ERRORS.invalid.code]: "template_invalid",
  [TEMPLATE_ERRORS.slotEmpty.code]: "slot_empty",
  [TEMPLATE_ERRORS.mergeTagEmpty.code]: "slot_empty",
  [TEMPLATE_ERRORS.lintFailed.code]: "lint_failed",
  [SEND_ERRORS.recipientNotAllowed.code]: "recipient_not_allowed",
});

/** The block reason of a refusal, or null for an error that is not one. */
export function blockReasonOf(error: unknown): { reason: SendBlockReason; error: AppError } | null {
  if (!isAppError(error)) return null;
  const reason = REASONS[error.code];
  return reason === undefined ? null : { reason, error };
}

/** Runs the checks; answers the sending mailbox's row, or throws the refusal. */
export async function checkSendable(
  runtime: EventRuntime,
  logger: Logger,
  message: ParsedOutboundMessage,
  allowlist: readonly string[] | null = null,
) {
  assertRecipientsAllowed(allowlist, [...message.to, ...message.cc]);
  const mailbox = await usableMailbox(runtime.db, message.workspaceId, message.mailboxId);
  await sendingAllowed(runtime.db, {
    workspaceId: message.workspaceId,
    mailboxId: message.mailboxId,
    address: mailbox.address,
    purpose: message.purpose,
    mainDomain: await domainSettings(runtime, logger).mainDomain(message.workspaceId),
  });
  for (const recipient of [...message.to, ...message.cc])
    await assertNotSuppressed(runtime.db, recipient.address, message.workspaceId);
  return mailbox;
}
