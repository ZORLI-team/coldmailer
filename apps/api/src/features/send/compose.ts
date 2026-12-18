/**
 * Composing a message (AC-F024-2, AC-F024-3): the template (stored or
 * inline) rendered with its slot values, the first-email lint on the body
 * the sender wrote, then the compliance footer and the signature below it; and the OutgoingMail the
 * adapter sends, with the thread headers of a reply and, on every cold
 * email, the RFC 8058 unsubscribe headers (AC-F023-1), added before the
 * provider signs the message so DKIM covers them.
 */
import type { OutgoingMail } from "@ce/adapters";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  assertFirstEmailLint,
  renderTemplate,
  withSignature,
  type LintLimits,
} from "@ce/core/templates";
import type { Database } from "@ce/db";
import { unsubscribeHeaders } from "../suppression/index.ts";
import { SEND_ERRORS } from "./errors.ts";
import { findTemplate, signatureFor } from "./library.ts";
import type { ParsedOutboundMessage } from "./model.ts";

export interface Composed {
  readonly subject: string;
  readonly text: string;
  readonly templateId: Id<"tpl"> | null;
}

/** Renders, lints and signs the message; throws the template's or the lint's refusal. */
export async function compose(
  db: Database,
  message: ParsedOutboundMessage,
  lint: LintLimits,
): Promise<Composed> {
  const source = message.template;
  let template: { subject: string; body: string } =
    source.kind === "inline" ? source : { subject: "", body: "" };
  if (source.kind === "stored") {
    const row = await findTemplate(db, message.workspaceId, source.templateId);
    if (row === null)
      throw new AppError(SEND_ERRORS.templateNotFound, {
        details: { templateId: source.templateId },
      });
    template = row;
  }
  const rendered = renderTemplate(template, message.values);
  if (message.firstEmail) assertFirstEmailLint(rendered.text, lint);
  const footer = message.footer;
  const body =
    footer === null
      ? rendered.text
      : `${rendered.text}\n\n${footer.optOutLine}\n${footer.postalAddress}`;
  const signature = message.signature
    ? await signatureFor(db, message.workspaceId, message.mailboxId, message.senderUserId)
    : null;
  return {
    subject: rendered.subject,
    text: withSignature(body, signature),
    templateId: source.kind === "stored" ? source.templateId : null,
  };
}

export interface MailParts {
  readonly messageId: Id<"msg">;
  readonly rfcMessageId: string;
  readonly from: { address: string; name: string | null };
  readonly composed: Composed;
  /** For the unsubscribe link: MASTER_KEY and the platform's origin it points at. */
  readonly masterKey: string | undefined;
  readonly baseUrl: string;
  /** With the database, the link is on the workspace's tracking domain when it has one (T-060). */
  readonly db?: Database;
  readonly logger?: Logger;
}

/** The message as the adapter sends it. */
export async function outgoingMail(
  message: ParsedOutboundMessage,
  parts: MailParts,
): Promise<OutgoingMail> {
  const recipient = message.to[0]?.address ?? "";
  const headers =
    message.purpose === "cold"
      ? {
          ...(await unsubscribeHeaders({
            masterKey: parts.masterKey,
            baseUrl: parts.baseUrl,
            db: parts.db,
            logger: parts.logger,
            workspaceId: message.workspaceId,
            recipient,
            mailbox: parts.from.address,
            messageId: parts.messageId,
          })),
        }
      : {};
  return {
    messageId: parts.rfcMessageId,
    from: parts.from,
    to: message.to,
    cc: message.cc,
    subject: parts.composed.subject,
    text: parts.composed.text,
    html: null,
    headers,
    inReplyTo: message.thread?.inReplyTo ?? null,
    references: message.thread?.references ?? [],
    providerThreadId: message.thread?.providerThreadId ?? null,
  };
}
