/**
 * Undoing an import (CR-247): the companies it added are archived, so they
 * leave the lists but are kept whole and can be restored. One that a
 * campaign holds or a sequence is emailing stays, as archiving it alone
 * would be refused. At most IMPORT_ROWS_MAX a call, oldest first; the caller
 * asks again until nothing is `left`. People it added to companies that were
 * there before stay: an import does not own those companies.
 */
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  asc,
  auditLog,
  companies,
  companyClaims,
  countAll,
  enrollments,
  eq,
  inArray,
  inJsonList,
  isNull,
  not,
  type Database,
  type ScopedRepository,
} from "@ce/db";
import { LIVE_STATUSES } from "../sequences/store.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import { importOf } from "./store.ts";

export interface UndoContext {
  readonly db: Database;
  readonly now: () => number;
  readonly logger: Logger;
  readonly correlationId: string;
  readonly member: { readonly workspaceId: Id<"ws">; readonly userId: string };
}

export interface UndoneImport {
  /** Archived by this call. */
  readonly archived: number;
  /** Still to archive; ask again until it is 0. */
  readonly left: number;
  /** In use by a campaign or a sequence, so they stay. */
  readonly inUse: number;
}

/** The import's companies in the lists, and those of them nothing uses. */
function conditions(workspace: ScopedRepository, importId: string) {
  const listed = and(eq(companies.importId, importId), isNull(companies.archivedAt));
  const free = and(
    listed,
    not(workspace.exists(companyClaims, eq(companyClaims.companyId, companies.id))),
    not(
      workspace.exists(
        enrollments,
        and(
          eq(enrollments.companyId, companies.id),
          inArray(enrollments.status, [...LIVE_STATUSES]),
        ),
      ),
    ),
  );
  return { listed, free };
}

type Condition = ReturnType<typeof conditions>["free"];

async function countOf(workspace: ScopedRepository, where: Condition): Promise<number> {
  const [row] = await workspace.aggregate(
    companies,
    { count: countAll },
    { where, groupBy: [companies.workspaceId] },
  );
  return row?.count ?? 0;
}

export async function undoImport(context: UndoContext, importId: string): Promise<UndoneImport> {
  const { db, logger, member } = context;
  const { status } = await importOf(db, member.workspaceId, importId);
  if (status === "running") throw new AppError(IMPORT_ERRORS.stillRunning);
  const workspace = db.forWorkspace(member.workspaceId);
  const { listed, free } = conditions(workspace, importId);
  const next = await workspace.select(companies, {
    where: free,
    orderBy: [asc(companies.id)],
    limit: IMPORT_ROWS_MAX,
  });
  let archived = 0;
  if (next.length > 0) {
    const archivedAt = context.now();
    const ids = next.map(({ id }) => id);
    const [changed] = await db.batch([
      // Asked again as it is changed: a campaign may have taken one since it was read.
      workspace.update(companies, { archivedAt }, and(free, inJsonList(companies.id, ids))),
      workspace.insert(auditLog, {
        actor: member.userId,
        action: "import.undone",
        subject: `import:${importId}`,
        before: null,
        after: { archivedAt, companies: ids.length },
        correlationId: context.correlationId,
      }),
    ]);
    archived = (changed as unknown[]).length;
  }
  const [all, left] = await Promise.all([countOf(workspace, listed), countOf(workspace, free)]);
  logger.info("import undone", { importId, archived, left });
  return { archived, left, inUse: all - left };
}
