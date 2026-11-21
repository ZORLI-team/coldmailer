/**
 * Reading what changed since a stored position (AC-F019-2) from Gmail's
 * history, oldest first and at most `limit` messages a call. The cursor is
 * the last history record read in full, plus how many messages of the next
 * record were already answered when a record held more than fit (`<id>+<n>`);
 * once every page is read it becomes the mailbox's current history id. A
 * position Gmail no longer keeps answers 404: the batch is `expired`, and the
 * caller re-reads its open outreach threads with `resync` (AC-F019-3).
 */
import type { ChangeBatch, FetchedMail, ReadOptions, SyncCursor } from "../contract/types.ts";
import type { GmailApi } from "./api.ts";
import { fetchMessage, folderOf } from "./messages.ts";
import { historySchema } from "./schemas.ts";

const CURSOR = /^(\d+)(?:\+(\d+))?$/;

interface Position {
  readonly historyId: string;
  /** Messages of the first record after `historyId` already answered. */
  readonly skip: number;
}

export function parseCursor(cursor: SyncCursor): Position | null {
  const match = CURSOR.exec(cursor);
  if (match?.[1] === undefined) return null;
  return { historyId: match[1], skip: Number(match[2] ?? 0) };
}

export function cursorOf(position: Position): SyncCursor {
  return position.skip === 0 ? position.historyId : `${position.historyId}+${position.skip}`;
}

interface Ref {
  readonly id: string;
  readonly labelIds?: readonly string[] | undefined;
}

/** The record's added messages, each once, leaving out those in no folder we read. */
function refsOf(record: { messagesAdded?: { message: Ref }[] | undefined }): Ref[] {
  const seen = new Set<string>();
  const refs: Ref[] = [];
  for (const { message } of record.messagesAdded ?? []) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    refs.push(message);
  }
  return refs;
}

const wanted = (ref: Ref) => ref.labelIds === undefined || folderOf(ref.labelIds) !== null;

export async function readHistory(
  api: GmailApi,
  cursor: SyncCursor,
  { limit }: ReadOptions,
): Promise<ChangeBatch> {
  const start = parseCursor(cursor);
  // A cursor this adapter did not issue cannot be read from: re-read the threads instead.
  if (start === null) return { kind: "expired" };
  const page = await api(
    {
      path: "/history",
      query: {
        startHistoryId: start.historyId,
        historyTypes: "messageAdded",
        maxResults: String(Math.max(limit, 1)),
      },
    },
    historySchema,
  );
  if (page === null) return { kind: "expired" };

  const messages: FetchedMail[] = [];
  let base = start.historyId;
  for (const [index, record] of (page.history ?? []).entries()) {
    const refs = refsOf(record);
    let taken = index === 0 ? start.skip : 0;
    for (const ref of refs.slice(taken)) {
      if (messages.length >= limit)
        return {
          kind: "changes",
          messages,
          cursor: cursorOf({ historyId: base, skip: taken }),
          more: true,
        };
      taken += 1;
      if (!wanted(ref)) continue;
      const mail = await fetchMessage(api, ref.id);
      if (mail !== null) messages.push(mail);
    }
    base = record.id;
  }
  if (page.nextPageToken !== undefined)
    return { kind: "changes", messages, cursor: base, more: true };
  return { kind: "changes", messages, cursor: page.historyId, more: false };
}
