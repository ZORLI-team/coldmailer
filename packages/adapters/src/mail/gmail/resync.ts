/**
 * Re-reading open outreach threads after the history position expired
 * (AC-F019-3): each thread is found by its Gmail thread id, else (or when
 * Gmail no longer has it) by its Message-IDs, and every message it holds in
 * the inbox or Sent is answered, oldest first. The fresh position is taken
 * before reading, so nothing that arrives meanwhile is missed; a message
 * read twice is stored once by the sync (AC-F025-4).
 */
import type { FetchedMail, ResyncResult, ThreadLocator } from "../contract/types.ts";
import type { GmailApi } from "./api.ts";
import { fetchMessage } from "./messages.ts";
import { messageListSchema, profileSchema, threadSchema } from "./schemas.ts";
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../contract/errors.ts";

/** The mailbox's current history id, as a cursor; no history is read. */
export async function currentHistoryId(api: GmailApi): Promise<string> {
  const profile = await api({ path: "/profile" }, profileSchema);
  if (profile === null)
    throw new AppError(MAIL_ERRORS.badResponse, { details: { path: "/profile" } });
  return profile.historyId;
}

async function threadByMessageId(api: GmailApi, messageId: string): Promise<string | null> {
  const list = await api(
    { path: "/messages", query: { q: `rfc822msgid:${messageId}`, maxResults: "1" } },
    messageListSchema,
  );
  return list?.messages?.[0]?.threadId ?? null;
}

async function messageIdsOfThread(api: GmailApi, threadId: string): Promise<string[] | null> {
  const thread = await api(
    { path: `/threads/${encodeURIComponent(threadId)}`, query: { format: "minimal" } },
    threadSchema,
  );
  return thread === null ? null : (thread.messages ?? []).map((message) => message.id);
}

/** The Gmail message ids of one stored thread. */
async function locate(api: GmailApi, locator: ThreadLocator): Promise<string[]> {
  if (locator.providerThreadId !== null) {
    const ids = await messageIdsOfThread(api, locator.providerThreadId);
    if (ids !== null) return ids;
  }
  const ids: string[] = [];
  const threads = new Set<string>();
  for (const messageId of locator.messageIds) {
    const threadId = await threadByMessageId(api, messageId);
    if (threadId === null || threads.has(threadId)) continue;
    threads.add(threadId);
    ids.push(...((await messageIdsOfThread(api, threadId)) ?? []));
  }
  return ids;
}

export async function resyncThreads(
  api: GmailApi,
  threads: readonly ThreadLocator[],
): Promise<ResyncResult> {
  const cursor = await currentHistoryId(api);
  const seen = new Set<string>();
  const messages: FetchedMail[] = [];
  for (const locator of threads)
    for (const id of await locate(api, locator)) {
      if (seen.has(id)) continue;
      seen.add(id);
      const mail = await fetchMessage(api, id);
      if (mail !== null) messages.push(mail);
    }
  messages.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  return { messages, cursor };
}
