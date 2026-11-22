/**
 * The connected Microsoft 365 mailboxes of every active workspace, for the
 * subscription keeper's scan. There is no workspaces table: provisioned
 * workspaces are the instance's directory entries (settings sections
 * `workspace_directory:<BuildBase id>`, T-015), read a page of
 * MAILBOXES_MAX at a time in section order; each active workspace's
 * Microsoft mailboxes are read in it (at most MAILBOXES_MAX, the most a
 * workspace may connect).
 */
import { MAILBOXES_MAX } from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import type { Id } from "@ce/core/ids";
import { and, asc, eq, gt, isNull, lt, mailboxes, settings, type Database } from "@ce/db";
import {
  DIRECTORY_SECTION_PREFIX,
  directoryEntrySchema,
} from "../../../../platform/provisioning/records.ts";
import { isWorkspaceActive } from "../../../../platform/provisioning/directory.ts";
import type { MailboxRef } from "./overrides.ts";

/** The first section after every directory section: `:` is followed by `;`. */
const DIRECTORY_END = `${DIRECTORY_SECTION_PREFIX.slice(0, -1)};`;

async function workspacePage(db: Database, after: string) {
  return await db.forInstance().select(settings, {
    where: and(gt(settings.section, after), lt(settings.section, DIRECTORY_END)),
    orderBy: [asc(settings.section)],
    limit: MAILBOXES_MAX,
  });
}

async function inWorkspace(db: Database, workspaceId: Id<"ws">): Promise<MailboxRef[]> {
  if (!(await isWorkspaceActive(db, workspaceId))) return [];
  const rows = await db.forWorkspace(workspaceId).select(mailboxes, {
    where: and(eq(mailboxes.provider, "microsoft"), isNull(mailboxes.removedAt)),
    limit: MAILBOXES_MAX,
  });
  return rows.map((row) => ({ workspaceId, mailboxId: row.id as Id<"mbx"> }));
}

export async function microsoftMailboxes(db: Database): Promise<MailboxRef[]> {
  const found: MailboxRef[] = [];
  let after = DIRECTORY_SECTION_PREFIX;
  for (;;) {
    const page = await workspacePage(db, after);
    for (const row of page) {
      const { workspaceId } = parseWith(directoryEntrySchema, row.value, {
        source: "workspace directory",
      });
      found.push(...(await inWorkspace(db, workspaceId)));
    }
    const last = page.at(-1);
    if (last === undefined || page.length < MAILBOXES_MAX) return found;
    after = last.section;
  }
}
