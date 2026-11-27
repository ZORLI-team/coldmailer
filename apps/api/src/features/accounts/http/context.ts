/**
 * The account routes' context for one request (CR-124): who is asking, the
 * database and clock, and the mailboxes whose commitments they may see: the
 * ones they may read in full (their own and shared ones). Reading needs
 * `resources.read`, like the company; changing it `threads.label`, which
 * everyone who works the inbox holds.
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { visibleMailboxes } from "../../inbox/index.ts";
import type { EditContext } from "../edits.ts";
import { fromMailboxes } from "../store.ts";

export const RESOURCES_READ = "resources.read";
export const ACCOUNT_UPDATE = "threads.label";

export async function accountsOf(c: Context<AppEnv>) {
  const viewer = await viewerOf(c);
  const runtime = createEventRuntime(c.env);
  const mailboxes = await visibleMailboxes(runtime.db, c.env.CACHE, viewer);
  const mailboxIds = mailboxes
    .filter((mailbox) => mailbox.access === "full")
    .map((mailbox) => mailbox.id);
  const edit: EditContext = {
    db: runtime.db,
    workspaceId: viewer.workspaceId,
    actor: viewer.userId,
    readable: fromMailboxes(mailboxIds),
    now: runtime.now,
  };
  return { viewer, db: runtime.db, mailboxIds, edit };
}
