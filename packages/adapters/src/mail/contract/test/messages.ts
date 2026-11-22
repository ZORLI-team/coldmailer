/**
 * Messages the contract suite plays with: inbound mail from a prospect and
 * outgoing mail from the connected mailbox, plus a reader for the headers
 * the suite checks.
 */
import PostalMime from "postal-mime";
import { formatDate } from "../mime.ts";
import type { FetchedMail, OutgoingMail } from "../types.ts";

export const PROSPECT = "dana@prospect.example";
export const CONTRACT_DATE = Date.UTC(2026, 10, 16, 9, 30);

let sequence = 0;

/** A fresh Message-ID on the given domain. */
export function newMessageId(domain = "contract.example"): string {
  sequence += 1;
  return `<contract-${sequence}@${domain}>`;
}

export interface InboundInput {
  to: string;
  subject: string;
  messageId?: string;
  inReplyTo?: string;
  references?: string[];
  from?: string;
  text?: string;
}

/** A plain text message as the prospect's mail server would deliver it. */
export function inboundMessage(input: InboundInput): { raw: string; messageId: string } {
  const messageId = input.messageId ?? newMessageId("prospect.example");
  const lines = [
    `From: Dana Prospect <${input.from ?? PROSPECT}>`,
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    `Date: ${formatDate(CONTRACT_DATE)}`,
    `Message-ID: ${messageId}`,
  ];
  if (input.inReplyTo) lines.push(`In-Reply-To: ${input.inReplyTo}`);
  if (input.references?.length) lines.push(`References: ${input.references.join(" ")}`);
  lines.push(
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    input.text ?? "Thanks for writing.",
  );
  return { raw: `${lines.join("\r\n")}\r\n`, messageId };
}

/** A first email from the mailbox, with the unsubscribe headers every cold email carries. */
export function outgoingMail(from: string, overrides: Partial<OutgoingMail> = {}): OutgoingMail {
  return {
    messageId: newMessageId(from.split("@")[1]),
    from: { address: from, name: "Sam Sender" },
    to: [{ address: PROSPECT, name: "Dana Prospect" }],
    cc: [],
    subject: "A question about your onboarding",
    text: "Hi Dana,\r\n\r\nWould a shorter onboarding help your team?\r\n\r\nSam",
    html: null,
    headers: {
      "List-Unsubscribe": "<https://track.example/u/tok123>, <mailto:unsubscribe@example.com>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    inReplyTo: null,
    references: [],
    providerThreadId: null,
    ...overrides,
  };
}

export interface ReadHeaders {
  messageId: string | undefined;
  inReplyTo: string | undefined;
  references: string[];
  subject: string | undefined;
  from: string | undefined;
  to: string[];
  header(name: string): string | undefined;
  text: string | undefined;
}

/** The headers and text of a raw message. */
export async function readMessage(raw: string | Uint8Array): Promise<ReadHeaders> {
  const email = await PostalMime.parse(raw);
  return {
    messageId: email.messageId,
    inReplyTo: email.inReplyTo,
    references: (email.references ?? "").split(/\s+/).filter(Boolean),
    subject: email.subject,
    from: email.from?.address,
    to: (email.to ?? []).flatMap((entry) => (entry.address ? [entry.address] : [])),
    header: (name) => email.headers.find((entry) => entry.key === name.toLowerCase())?.value,
    text: email.text,
  };
}

/** The Message-IDs of fetched messages, in order. */
export async function messageIdsOf(messages: readonly FetchedMail[]): Promise<string[]> {
  const ids: string[] = [];
  for (const message of messages) ids.push((await readMessage(message.raw)).messageId ?? "");
  return ids;
}

/** The raw messages carrying this Message-ID. */
export async function withMessageId(raws: readonly string[], messageId: string): Promise<string[]> {
  const found: string[] = [];
  for (const raw of raws) if ((await readMessage(raw)).messageId === messageId) found.push(raw);
  return found;
}
