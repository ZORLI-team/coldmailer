/**
 * The folders the adapter reads, and reading one message as raw RFC 5322
 * bytes (`/messages/{id}/$value`): Sent Items for copies of what the mailbox
 * sent, and for mail it received the inbox, Junk Email and Archive (CR-139),
 * since a reply marked as junk or archived before the sync read it is still
 * a reply. A mailbox may have no Archive folder.
 */
import type { FetchedMail, MailFolder } from "../contract/types.ts";
import type { GraphApi } from "./api.ts";
import type { MessageRef } from "./schemas.ts";

export interface GraphFolder {
  readonly key: "inbox" | "sent" | "junk" | "archive";
  /** Graph's well-known folder name. */
  readonly name: "inbox" | "sentitems" | "junkemail" | "archive";
  readonly folder: MailFolder;
  /** The mailbox may not have it: Graph answers 404, and it is not read. */
  readonly optional: boolean;
}

export const GRAPH_FOLDERS: readonly GraphFolder[] = Object.freeze([
  { key: "inbox", name: "inbox", folder: "inbox", optional: false },
  { key: "sent", name: "sentitems", folder: "sent", optional: false },
  { key: "junk", name: "junkemail", folder: "inbox", optional: true },
  { key: "archive", name: "archive", folder: "inbox", optional: true },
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
