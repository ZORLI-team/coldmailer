/**
 * The demo messages' raw copies (T-037): each demo message as the plain-text
 * RFC 5322 message the inbound sync would have stored in R2 at
 * `raw/<workspace>/<message>.eml`, so the inbox's reading pane shows real
 * text. The D1 rows (threads-writer.ts) name these keys; `pnpm seed:demo`
 * puts the objects in the local R2 bucket after the rows commit. Nothing is
 * sent and no mail host is named: the addresses are the example's own.
 */
import type { SeedDemoResult } from "./seed.ts";
import type { DemoMessage, DemoThread } from "./types.ts";

/** The R2 key the inbound sync uses for a message's raw copy. */
export function demoRawKey(workspaceId: string, messageId: string): string {
  return `raw/${workspaceId}/${messageId}.eml`;
}

function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

function messageIdOf(message: DemoMessage): string {
  return `<${message.id.toLowerCase()}@${domainOf(message.from.email)}>`;
}

/** The message as RFC 5322 text: plain text, UTF-8, CRLF line ends. */
export function demoRawMessage(thread: DemoThread, message: DemoMessage): string {
  const [first] = thread.messages;
  const reply = first !== undefined && first.id !== message.id;
  const headers = [
    `From: ${message.from.name} <${message.from.email}>`,
    `To: ${message.to.name} <${message.to.email}>`,
    `Subject: ${reply ? "Re: " : ""}${thread.subject}`,
    `Date: ${new Date(message.sentAt).toUTCString()}`,
    `Message-ID: ${messageIdOf(message)}`,
    ...(reply ? [`In-Reply-To: ${messageIdOf(first)}`, `References: ${messageIdOf(first)}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
  ];
  return `${headers.join("\r\n")}\r\n\r\n${message.body.replace(/\r?\n/g, "\r\n")}\r\n`;
}

/** Where the raw copies go: an R2 bucket binding, or anything with its `put`. */
export interface DemoBlobWriter {
  put(key: string, value: string): Promise<unknown>;
}

/** Writes every demo message's raw copy; says how many it wrote. Rewritten on every seed. */
export async function seedDemoRawMessages(
  blobs: DemoBlobWriter,
  seeded: Pick<SeedDemoResult, "workspaceId" | "data">,
): Promise<number> {
  const writes = seeded.data.threads.flatMap((thread) =>
    thread.messages.map((message) =>
      blobs.put(demoRawKey(seeded.workspaceId, message.id), demoRawMessage(thread, message)),
    ),
  );
  await Promise.all(writes);
  return writes.length;
}
