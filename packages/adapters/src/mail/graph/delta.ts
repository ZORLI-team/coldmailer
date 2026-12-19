/**
 * Reading what changed (F-044) with Graph delta queries, one round per
 * folder (`messages.ts`: the inbox, Sent Items, Junk Email and Archive). A
 * folder the mailbox does not have (404) is kept as null and not read; a
 * folder a stored cursor does not name yet starts from now. The mailbox's position is taken by
 * running each folder's first round filtered to mail received from now on
 * and keeping its delta link, so no history is read (docs/REFERENCE.md,
 * onboarding order). Later reads follow the stored links, at most `limit`
 * messages a call, oldest first; a delta token Graph no longer keeps
 * answers 410, and the batch is `expired`: the caller re-reads its open
 * outreach threads with `resync`.
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../contract/errors.ts";
import type { ChangeBatch, FetchedMail, ReadOptions, SyncCursor } from "../contract/types.ts";
import { GRAPH_ROOT, type GraphApi } from "./api.ts";
import { decodeCursor, encodeCursor, type FolderPosition } from "./cursor.ts";
import {
  byReceived,
  fetchMail,
  GRAPH_FOLDERS,
  MESSAGE_FIELDS,
  type GraphFolder,
} from "./messages.ts";
import { deltaPageSchema, type DeltaPage } from "./schemas.ts";

/** The first delta round of a folder, for mail received from `since` on. */
function firstRound(folder: GraphFolder, since: number): string {
  const url = new URL(`${GRAPH_ROOT}/me/mailFolders/${folder.name}/messages/delta`);
  url.searchParams.set("$select", MESSAGE_FIELDS);
  url.searchParams.set("$filter", `receivedDateTime ge ${new Date(since).toISOString()}`);
  return url.toString();
}

type Page = DeltaPage | "gone" | "missing";

async function page(api: GraphApi, link: string, pageSize?: number): Promise<Page> {
  const call = pageSize === undefined ? { url: link } : { url: link, pageSize };
  const answer = await api.delta(call, deltaPageSchema);
  if (answer === null) return "missing";
  return answer;
}

/**
 * Follows a round's links to its delta link, answering nothing it passes;
 * null for a folder the mailbox does not have.
 */
async function roundEnd(api: GraphApi, folder: GraphFolder, since: number): Promise<string | null> {
  let link = firstRound(folder, since);
  for (;;) {
    const answer = await page(api, link);
    if (answer === "missing" && folder.optional) return null;
    if (typeof answer === "string")
      throw new AppError(MAIL_ERRORS.badResponse, { details: { path: "delta" } });
    const next = answer["@odata.nextLink"];
    if (next === undefined) return answer["@odata.deltaLink"] ?? link;
    link = next;
  }
}

async function startOf(api: GraphApi, folder: GraphFolder, now: number) {
  const link = await roundEnd(api, folder, now);
  return link === null ? null : { link, skip: 0 };
}

/** Each folder's position: null for a folder the mailbox lacks, absent before it is started. */
type Positions = Partial<Record<GraphFolder["key"], FolderPosition | null>>;

/** The mailbox as it is now; no message is read. */
export async function currentPosition(api: GraphApi, now: number): Promise<SyncCursor> {
  const position: Positions = {};
  for (const folder of GRAPH_FOLDERS) position[folder.key] = await startOf(api, folder, now);
  const { inbox, sent } = position;
  if (!inbox || !sent) throw new AppError(MAIL_ERRORS.badResponse, { details: { path: "delta" } });
  return encodeCursor({ ...position, inbox, sent });
}

type FolderRead =
  { kind: "read"; position: FolderPosition | null; done: boolean } | { kind: "expired" };

/** Reads one folder until it is caught up or `messages` holds `limit`. */
async function readFolder(
  api: GraphApi,
  folder: GraphFolder,
  start: FolderPosition,
  messages: FetchedMail[],
  limit: number,
  now: number,
): Promise<FolderRead> {
  let position = start;
  for (;;) {
    const budget = limit - messages.length;
    if (budget <= 0) return { kind: "read", position, done: false };
    const answer = await page(api, position.link, budget + position.skip);
    // An optional folder deleted since: no longer read.
    if (answer === "missing" && folder.optional)
      return { kind: "read", position: null, done: true };
    if (typeof answer === "string") return { kind: "expired" };
    const items = answer.value.slice(position.skip);
    const taken = items.slice(0, budget);
    for (const item of taken) {
      if (item["@removed"] !== undefined) continue;
      const mail = await fetchMail(api, item, folder.folder, now);
      if (mail !== null) messages.push(mail);
    }
    if (taken.length < items.length)
      return {
        kind: "read",
        position: { ...position, skip: position.skip + taken.length },
        done: false,
      };
    const next = answer["@odata.nextLink"];
    if (next === undefined)
      return {
        kind: "read",
        position: { link: answer["@odata.deltaLink"] ?? position.link, skip: 0 },
        done: true,
      };
    position = { link: next, skip: 0 };
  }
}

export async function readChanges(
  api: GraphApi,
  cursor: SyncCursor,
  { limit }: ReadOptions,
  now: number,
): Promise<ChangeBatch> {
  const start = decodeCursor(cursor);
  // A cursor this adapter did not issue cannot be read from: re-read the threads instead.
  if (start === null) return { kind: "expired" };
  const next: Positions = { ...start };
  const messages: FetchedMail[] = [];
  let more = false;
  for (const folder of GRAPH_FOLDERS) {
    const position = next[folder.key];
    if (position === null) continue;
    if (position === undefined) {
      next[folder.key] = await startOf(api, folder, now);
      continue;
    }
    const read = await readFolder(api, folder, position, messages, Math.max(limit, 1), now);
    if (read.kind === "expired") return { kind: "expired" };
    next[folder.key] = read.position;
    if (!read.done) {
      more = true;
      break;
    }
  }
  const { inbox, sent } = next;
  if (!inbox || !sent) return { kind: "expired" };
  messages.sort(byReceived);
  return { kind: "changes", messages, cursor: encodeCursor({ ...next, inbox, sent }), more };
}
