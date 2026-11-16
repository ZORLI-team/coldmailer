/**
 * The body of a verified Gmail push: Pub/Sub's envelope, whose `data` is
 * base64 JSON naming the mailbox and its new history id. Parsed with zod
 * only after the token is verified (CL-SEC-03).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import { fromBase64Url } from "../base64.ts";

const envelopeSchema = z.object({
  message: z.object({
    data: z.string().min(1),
    messageId: z.string().min(1).optional(),
    message_id: z.string().min(1).optional(),
  }),
  subscription: z.string().min(1),
});

const dataSchema = z.object({
  emailAddress: z.email(),
  historyId: z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]).transform(String),
});

export interface GmailPush {
  /** The mailbox's address, lower case. */
  readonly address: string;
  readonly historyId: string;
  /** Pub/Sub's id of the message: the same push delivered again carries the same id. */
  readonly messageId: string;
  readonly subscription: string;
}

function invalid(part: string): never {
  throw new AppError(CORE_ERRORS.invalidInput, { details: { source: "gmail push", part } });
}

export function parseGmailPush(body: unknown): GmailPush {
  const envelope = envelopeSchema.safeParse(body);
  if (!envelope.success) invalid("envelope");
  const { message, subscription } = envelope.data;
  const messageId = message.messageId ?? message.message_id;
  if (messageId === undefined) invalid("message_id");
  const bytes = fromBase64Url(message.data);
  let decoded: unknown = null;
  try {
    decoded = bytes === null ? null : JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    invalid("data");
  }
  const data = dataSchema.safeParse(decoded);
  if (!data.success) invalid("data");
  return {
    address: data.data.emailAddress.toLowerCase(),
    historyId: data.data.historyId,
    messageId,
    subscription,
  };
}
