/**
 * Reads a fetched message's headers with postal-mime (D-018): its
 * Message-ID (or, without one, an id made from the hash of its bytes, so the
 * same bytes always get the same id), In-Reply-To and References, subject,
 * sender, recipients and Reply-To (lower case), date, and the delivery status or
 * complaint report it carries, if any. Nothing of the body is kept: the raw bytes go to R2 as
 * they came. Mail that cannot be read is answered as null and skipped.
 */
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import PostalMime, { type Address, type Email } from "postal-mime";
import { readComplaintReport, type ComplaintReport } from "./arf.ts";
import { readDeliveryReport, type DeliveryReport } from "./dsn.ts";
import { firstMessageId, messageIdsIn, subjectKeyOf } from "./subject.ts";

export interface ParsedMail {
  readonly rfcMessageId: string;
  readonly inReplyTo: string | null;
  readonly references: readonly string[];
  readonly subject: string;
  readonly subjectKey: string;
  /** The sender's address, lower case, or null when it has none. */
  readonly from: string | null;
  readonly to: readonly string[];
  readonly cc: readonly string[];
  /** Where the sender asks replies to go (Reply-To); empty when it is the sender. */
  readonly replyTo: readonly string[];
  /** The Date header, or null when it is missing or unreadable. */
  readonly date: number | null;
  readonly report: DeliveryReport | null;
  /** The complaint report it is, if any (CR-169). */
  readonly complaint: ComplaintReport | null;
}

/** Made-up Message-IDs live under a reserved domain (RFC 2606), so they never meet a real one. */
const NO_ID_DOMAIN = "no-message-id.invalid";

async function hashOf(raw: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", raw);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function addressesOf(list: readonly Address[] | Address | undefined): string[] {
  if (list === undefined) return [];
  const flat = (Array.isArray(list) ? list : [list]).flatMap((entry: Address) =>
    entry.group === undefined ? [entry] : entry.group,
  );
  return [
    ...new Set(
      flat
        .map((mailbox) => mailbox.address.trim().toLowerCase())
        .filter((address) => address.includes("@")),
    ),
  ];
}

function dateOf(email: Email): number | null {
  if (email.date === undefined) return null;
  const at = Date.parse(email.date);
  return Number.isNaN(at) ? null : at;
}

export async function parseMail(raw: Uint8Array, logger: Logger): Promise<ParsedMail | null> {
  let email: Email;
  try {
    email = await PostalMime.parse(raw);
  } catch (error) {
    logger.warn("a fetched message could not be read; it is skipped", {
      code: toAppError(error).code,
    });
    return null;
  }
  const subject = (email.subject ?? "").replace(/[\r\n]+/gu, " ").trim();
  const [from = null] = addressesOf(email.from);
  return {
    rfcMessageId: firstMessageId(email.messageId) ?? `<${await hashOf(raw)}@${NO_ID_DOMAIN}>`,
    inReplyTo: firstMessageId(email.inReplyTo),
    references: messageIdsIn(email.references),
    subject,
    subjectKey: subjectKeyOf(subject),
    from,
    to: addressesOf(email.to),
    cc: addressesOf(email.cc),
    replyTo: addressesOf(email.replyTo),
    date: dateOf(email),
    report: readDeliveryReport(email),
    complaint: readComplaintReport(email),
  };
}
