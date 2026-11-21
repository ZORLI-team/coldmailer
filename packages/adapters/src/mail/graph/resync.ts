/**
 * Re-reading open outreach threads after a delta token expired: each thread
 * is found by its conversation id, else by its Message-IDs
 * (`internetMessageId eq '…'`), and every message of those conversations in
 * the inbox or Sent Items is answered, oldest first. The fresh position is
 * taken before reading, so nothing that arrives meanwhile is missed; a
 * message read twice is stored once by the sync (AC-F025-4).
 */
import type { FetchedMail, ResyncResult, ThreadLocator } from "../contract/types.ts";
import type { GraphApi } from "./api.ts";
import { currentPosition } from "./delta.ts";
import { byReceived, fetchMail, GRAPH_FOLDERS, MESSAGE_FIELDS, odataString } from "./messages.ts";
import { messageListSchema } from "./schemas.ts";

function listUrl(path: string, filter: string): string {
  const query = new URLSearchParams({ $select: MESSAGE_FIELDS, $filter: filter });
  return `${path}?${query.toString()}`;
}

async function conversationsOf(api: GraphApi, locator: ThreadLocator): Promise<string[]> {
  const found = new Set<string>();
  if (locator.providerThreadId !== null) found.add(locator.providerThreadId);
  for (const messageId of locator.messageIds) {
    const list = await api.json(
      { url: listUrl("/me/messages", `internetMessageId eq ${odataString(messageId)}`) },
      messageListSchema,
    );
    for (const ref of list?.value ?? []) if (ref.conversationId) found.add(ref.conversationId);
  }
  return [...found];
}

export async function resyncThreads(
  api: GraphApi,
  threads: readonly ThreadLocator[],
  now: number,
): Promise<ResyncResult> {
  const cursor = await currentPosition(api, now);
  const seen = new Set<string>();
  const messages: FetchedMail[] = [];
  const conversations = new Set<string>();
  for (const locator of threads)
    for (const conversation of await conversationsOf(api, locator)) conversations.add(conversation);
  for (const conversation of conversations)
    for (const folder of GRAPH_FOLDERS) {
      const filter = `conversationId eq ${odataString(conversation)}`;
      const list = await api.json(
        { url: listUrl(`/me/mailFolders/${folder.name}/messages`, filter) },
        messageListSchema,
      );
      for (const ref of list?.value ?? []) {
        if (seen.has(ref.id)) continue;
        seen.add(ref.id);
        const mail = await fetchMail(api, ref, folder.folder, now);
        if (mail !== null) messages.push(mail);
      }
    }
  messages.sort(byReceived);
  return { messages, cursor };
}
