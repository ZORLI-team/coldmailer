/**
 * Reads the headers the mail fakes need (threading, recipients, IMAP SEARCH)
 * from a raw message, and base64url as Gmail uses it. Shared by the fake
 * Gmail and the fake SMTP and IMAP servers.
 */
import PostalMime from "postal-mime";

export interface MailHeaders {
  readonly messageId: string | undefined;
  readonly inReplyTo: string | undefined;
  readonly references: string[];
  readonly subject: string | undefined;
  readonly from: string | undefined;
  /** To, Cc and Bcc addresses, lower case. */
  readonly recipients: string[];
  /** Every header, name in lower case, value unfolded. */
  readonly all: { key: string; value: string }[];
}

export async function readHeaders(raw: Uint8Array): Promise<MailHeaders> {
  const email = await PostalMime.parse(raw);
  const addresses = [...(email.to ?? []), ...(email.cc ?? []), ...(email.bcc ?? [])].flatMap(
    (entry) =>
      entry.address ? [entry.address] : (entry.group ?? []).map((member) => member.address),
  );
  return {
    messageId: email.messageId,
    inReplyTo: email.inReplyTo,
    references: (email.references ?? "").split(/\s+/).filter(Boolean),
    subject: email.subject,
    from: email.from?.address?.toLowerCase(),
    recipients: addresses.map((address) => address.toLowerCase()),
    all: email.headers.map(({ key, value }) => ({ key, value })),
  };
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decodes base64url (or plain base64); null when the text is not base64. */
export function fromBase64Url(text: string): Uint8Array | null {
  const normal = text.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normal)) return null;
  try {
    const binary = atob(normal.padEnd(Math.ceil(normal.length / 4) * 4, "="));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

export const textBytes = (text: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(new TextEncoder().encode(text));
export const bytesText = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
