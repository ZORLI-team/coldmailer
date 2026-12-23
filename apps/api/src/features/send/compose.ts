/**
 * Composing a message (AC-F024-2, AC-F024-3): the template (stored or
 * inline) rendered with its slot values, the first-email lint on the body
 * the sender wrote, then the compliance footer and the signature below it. The
 * company's and the mailbox's merge tags (CR-164) are filled in all of them,
 * and `{{unsubscribe_link}}` in the footer. And the OutgoingMail the adapter
 * sends, with the thread headers of a reply and, on every cold email, the RFC 8058 unsubscribe headers (AC-F023-1), added before the
 * provider signs the message so DKIM covers them.
 */
import type { OutgoingMail } from "@ce/adapters";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  assertFirstEmailLint,
  emptySlots,
  mergeTagLevel,
  renderBlock,
  renderTemplate,
  TEMPLATE_ERRORS,
  UNSUBSCRIBE_LINK_TAG,
  withSignature,
  type LintLimits,
} from "@ce/core/templates";
import type { Database } from "@ce/db";
import { mergeTagValues, overlaid } from "../merge-tags/values.ts";
import { unsubscribeHeaders } from "../suppression/index.ts";
import { SEND_ERRORS } from "./errors.ts";
import { findTemplate, signatureFor } from "./library.ts";
import type { ParsedOutboundMessage } from "./model.ts";

export interface Composed {
  readonly subject: string;
  readonly text: string;
  readonly templateId: Id<"tpl"> | null;
}

/** Refuses an email that needs a company or mailbox tag nobody has filled in. */
function assertTagsFilled(texts: readonly string[], values: Parameters<typeof emptySlots>[1]) {
  const slots = emptySlots(texts, values).filter((name) => mergeTagLevel(name) !== null);
  if (slots.length > 0) throw new AppError(TEMPLATE_ERRORS.mergeTagEmpty, { details: { slots } });
}

/**
 * Renders, lints and signs the message; throws the template's or the lint's
 * refusal. `unsubscribeLink` answers what `{{unsubscribe_link}}` says, and is
 * asked only when the footer uses it.
 */
export async function compose(
  db: Database,
  message: ParsedOutboundMessage,
  lint: LintLimits,
  unsubscribeLink: () => Promise<string>,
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
  const signature = message.signature
    ? await signatureFor(db, message.workspaceId, message.mailboxId, message.senderUserId)
    : null;
  const { footer } = message;
  const footerText = footer === null ? null : `${footer.optOutLine}\n${footer.postalAddress}`;
  const emails = [template.subject, template.body];
  const tags = await mergeTagValues(db.forWorkspace(message.workspaceId), message.mailboxId, [
    ...emails,
    footerText ?? "",
    signature ?? "",
  ]);
  // A value the enrolment was given for such a slot still fills it while the tag has none.
  const data = overlaid(message.values.data, tags);
  assertTagsFilled(emails, data);
  const rendered = renderTemplate(template, { data, ai: message.values.ai });
  if (message.firstEmail) assertFirstEmailLint(rendered.text, lint);
  const footerValues =
    footerText?.includes(UNSUBSCRIBE_LINK_TAG) === true
      ? { ...data, [UNSUBSCRIBE_LINK_TAG]: await unsubscribeLink() }
      : data;
  const body =
    footerText === null
      ? rendered.text
      : `${rendered.text}\n\n${renderBlock(footerText, footerValues)}`;
  return {
    subject: rendered.subject,
    text: withSignature(body, signature === null ? null : renderBlock(signature, tags)),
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
