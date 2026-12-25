/**
 * The thread list (AC-F028-1): one D1 query over `inbox_threads` for the
 * mailboxes a member may read, newest activity first, INBOX_PAGE_SIZE at a
 * time, keyset-paged on (last_activity_at, thread_id). Search (AC-F028-3)
 * adds its conditions to the same query.
 */
import { INBOX_PAGE_SIZE } from "@ce/core/constants";
import { ID_BODY_PATTERN, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  desc,
  eq,
  gt,
  inboxThreads,
  inJsonList,
  lt,
  or,
  type Database,
  type Row,
  type SelectOptions,
} from "@ce/db";
import { authorizeContentRead, type Viewer } from "../../platform/ownership/index.ts";
import { filterCondition, type InboxFilter } from "./counters.ts";
import type { VisibleMailbox } from "./visible.ts";

export type InboxThreadRow = Row<typeof inboxThreads>;

export interface ThreadPage {
  readonly items: InboxThreadRow[];
  /** The `before` of the next page; null on the last. */
  readonly next: string | null;
}

/** `<last activity ms>:<thread id>`, the keyset of a page's last thread. */
export const CURSOR_PATTERN = new RegExp(`^(\\d{1,15}):(thr_${ID_BODY_PATTERN})$`);

function cursorOf(row: InboxThreadRow): string {
  return `${row.lastActivityAt}:${row.threadId}`;
}

function before(cursor: string | null): SelectOptions["where"] {
  const match = cursor === null ? null : CURSOR_PATTERN.exec(cursor);
  if (match === null) return undefined;
  const at = Number(match[1]);
  const id = match[2] ?? "";
  return or(
    lt(inboxThreads.lastActivityAt, at),
    and(eq(inboxThreads.lastActivityAt, at), lt(inboxThreads.threadId, id)),
  );
}

export interface ThreadQuery {
  readonly mailboxes: readonly VisibleMailbox[];
  readonly filter: InboxFilter;
  readonly before: string | null;
  /** Only the threads assigned to this member (CR-139). */
  readonly assignedTo?: string | null;
  /** More conditions, from search. */
  readonly where?: SelectOptions["where"];
}

/** The query behind a page: one select, with every condition in it (for EXPLAIN QUERY PLAN too). */
export function threadPageQuery(db: Database, workspaceId: Id<"ws">, query: ThreadQuery) {
  return db.forWorkspace(workspaceId).select(inboxThreads, {
    where: and(
      inJsonList(
        inboxThreads.mailboxId,
        query.mailboxes.map((mailbox) => mailbox.id),
      ),
      gt(inboxThreads.messageCount, 0),
      filterCondition(query.filter),
      before(query.before),
      query.assignedTo == null ? undefined : eq(inboxThreads.assignedTo, query.assignedTo),
      query.where,
    ),
    orderBy: [desc(inboxThreads.lastActivityAt), desc(inboxThreads.threadId)],
    limit: INBOX_PAGE_SIZE + 1,
  });
}

export interface ReadContext {
  readonly db: Database;
  readonly viewer: Viewer;
  readonly correlationId: Id<"cor">;
  readonly logger: Logger;
  /** The clock (the runtime's); the Worker's when left out. */
  readonly now?: () => number;
}

/**
 * One page of threads. An admin reading members' private mailboxes (when
 * the workspace allows it) has each such mailbox's read audited, through
 * the same check that guards a thread's content.
 */
export async function listThreads(context: ReadContext, query: ThreadQuery): Promise<ThreadPage> {
  if (query.mailboxes.length === 0) return { items: [], next: null };
  const rows = await threadPageQuery(context.db, context.viewer.workspaceId, query);
  const items = rows.slice(0, INBOX_PAGE_SIZE);
  const audited = new Set(
    query.mailboxes.filter((mailbox) => mailbox.access === "audited").map((mailbox) => mailbox.id),
  );
  for (const mailboxId of new Set(items.map((row) => row.mailboxId)))
    if (audited.has(mailboxId))
      await authorizeContentRead(context.db, {
        viewer: context.viewer,
        resource: { resourceType: "mailbox", resourceId: mailboxId },
        correlationId: context.correlationId,
        listing: { now: context.now?.() ?? Date.now() },
      });
  const last = items.at(-1);
  return {
    items,
    next: rows.length > INBOX_PAGE_SIZE && last !== undefined ? cursorOf(last) : null,
  };
}
