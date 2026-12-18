/**
 * Reads a stored message for triage: its raw copy from R2
 * (`raw/<workspace>/<message>.eml`), parsed with postal-mime (D-018), into
 * its headers (lower-case names), subject, cleaned text and the names of
 * its attachments. Nothing read here is logged or stored.
 */
import { AppError } from "@ce/core/errors";
import PostalMime, { type Email } from "postal-mime";
import { cleanReply, readableReply, textFromHtml } from "./clean.ts";
import { TRIAGE_ERRORS } from "./errors.ts";
import type { MailHeaders } from "./rules.ts";

export interface ReadMessage {
  readonly headers: MailHeaders;
  readonly subject: string;
  /** The newest text only (`cleanReply`). */
  readonly text: string;
  readonly attachments: readonly string[];
}

export type BlobReader = Pick<R2Bucket, "get">;

function headersOf(email: Email): MailHeaders {
  const map = new Map<string, string[]>();
  for (const header of email.headers) {
    const name = header.key.toLowerCase();
    map.set(name, [...(map.get(name) ?? []), header.value]);
  }
  return map;
}

/** Parses raw message bytes. */
export async function readRaw(raw: ArrayBuffer | Uint8Array): Promise<ReadMessage> {
  let email: Email;
  try {
    email = await PostalMime.parse(raw);
  } catch {
    throw new AppError(TRIAGE_ERRORS.unreadable);
  }
  const body = email.text ?? (email.html === undefined ? "" : textFromHtml(email.html));
  return {
    headers: headersOf(email),
    subject: (email.subject ?? "").replace(/[\r\n]+/g, " ").trim(),
    text: cleanReply(body),
    attachments: email.attachments
      .map((attachment) => attachment.filename ?? "")
      .filter((name) => name !== ""),
  };
}

/** What the inbox shows of raw message bytes: `readableReply` of its text (CR-139). */
export async function readShown(raw: ArrayBuffer | Uint8Array): Promise<string> {
  let email: Email;
  try {
    email = await PostalMime.parse(raw);
  } catch {
    throw new AppError(TRIAGE_ERRORS.unreadable);
  }
  return readableReply(email.text ?? (email.html === undefined ? "" : textFromHtml(email.html)));
}

/** Reads the stored raw copy at `key`. */
export async function readStored(blobs: BlobReader, key: string): Promise<ReadMessage> {
  const object = await blobs.get(key);
  if (object === null) throw new AppError(TRIAGE_ERRORS.rawMissing, { details: { key } });
  return readRaw(await object.arrayBuffer());
}
