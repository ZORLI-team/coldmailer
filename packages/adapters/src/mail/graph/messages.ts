/**
 * The two folders the adapter reads, and reading one message as raw RFC
 * 5322 bytes (`/messages/{id}/$value`): the inbox for mail the mailbox
 * received, Sent Items for copies of what it sent.
 */
import type { FetchedMail, MailFolder } from "../contract/types.ts";
import type { GraphApi } from "./api.ts";
import type { MessageRef } from "./schemas.ts";

export interface GraphFolder {
  readonly key: "inbox" | "sent";
  /** Graph's well-known folder name. */
  readonly name: "inbox" | "sentitems";
  readonly folder: MailFolder;
}

export const GRAPH_FOLDERS: readonly GraphFolder[] = Object.freeze([
  { key: "inbox", name: "inbox", folder: "inbox" },
  { key: "sent", name: "sentitems", folder: "sent" },
]);

/** The fields every message read asks for. */
export const MESSAGE_FIELDS = "id,conversationId,internetMessageId,receivedDateTime";

/** An OData string literal: single quotes doubled. */
export function odataString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** The message as fetched mail, or null when it is gone. */
export async function fetchMail(
  api: GraphApi,
  ref: MessageRef,
  folder: MailFolder,
  now: number,
): Promise<FetchedMail | null> {
  const raw = await api.bytes({ url: `/me/messages/${encodeURIComponent(ref.id)}/$value` });
  if (raw === null) return null;
  const received = ref.receivedDateTime ? Date.parse(ref.receivedDateTime) : now;
  return {
    providerMessageId: ref.id,
    providerThreadId: ref.conversationId ?? null,
    folder,
    receivedAt: new Date(received).toISOString(),
    raw,
  };
}

export const byReceived = (a: FetchedMail, b: FetchedMail): number =>
  a.receivedAt.localeCompare(b.receivedAt);
