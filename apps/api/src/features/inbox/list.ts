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
  eq,
  gt,
  inboxThreads,
  inJsonList,
  type Database,
  type Row,
  type SelectOptions,
} from "@ce/db";
import { authorizeContentRead, type Viewer } from "../../platform/ownership/index.ts";
import { filterCondition, type InboxFilter } from "./counters.ts";
import type { VisibleMailbox } from "./visible.ts";
import { afterText, defineList, type ListRead, type Page } from "../../http/lists/index.ts";
import { z } from "@hono/zod-openapi";

export type InboxThreadRow = Row<typeof inboxThreads>;

/** The threads of an inbox, newest activity first. */
export const THREADS = defineList({
  sorts: {
    lastActivityAt: [
      { field: "lastActivityAt", column: inboxThreads.lastActivityAt },
      { field: "threadId", column: inboxThreads.threadId },
    ],
  },
  defaultSort: "-lastActivityAt",
  filters: {},
  pageSize: INBOX_PAGE_SIZE,
  legacy: afterText(
    "before",
    z.string().regex(new RegExp(`^\\d{1,15}:thr_${ID_BODY_PATTERN}$`)),
    (value) => {
      const [at, id = ""] = value.split(":");
      return [Number(at), id];
    },
    (last) => last.join(":"),
  ),
});

export type ThreadPage = Page<InboxThreadRow, string>;

export interface ThreadQuery {
  readonly mailboxes: readonly VisibleMailbox[];
  readonly filter: InboxFilter;
  /** Which page, in which order. */
  readonly read: ListRead<string>;
  /** Only the threads assigned to this member (CR-139). */
  readonly assignedTo?: string | null;
  /** More conditions, from search. */
  readonly where?: SelectOptions["where"];
}

/** The query behind a page: one select, with every condition in it (for EXPLAIN QUERY PLAN too). */
export function threadPageQuery(db: Database, workspaceId: Id<"ws">, query: ThreadQuery) {
  return db.forWorkspace(workspaceId).select(inboxThreads, {
    ...query.read,
    where: and(
      inJsonList(
        inboxThreads.mailboxId,
        query.mailboxes.map((mailbox) => mailbox.id),
      ),
      gt(inboxThreads.messageCount, 0),
      filterCondition(query.filter),
      query.read.where,
      query.assignedTo == null ? undefined : eq(inboxThreads.assignedTo, query.assignedTo),
      query.where,
    ),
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
  if (query.mailboxes.length === 0) return query.read.pageOf([]);
  const page = query.read.pageOf(
    await threadPageQuery(context.db, context.viewer.workspaceId, query),
  );
  const audited = new Set(
    query.mailboxes.filter((mailbox) => mailbox.access === "audited").map((mailbox) => mailbox.id),
  );
  for (const mailboxId of new Set(page.rows.map((row) => row.mailboxId)))
    if (audited.has(mailboxId))
      await authorizeContentRead(context.db, {
        viewer: context.viewer,
        resource: { resourceType: "mailbox", resourceId: mailboxId },
        correlationId: context.correlationId,
        listing: { now: context.now?.() ?? Date.now() },
      });
  return page;
}
