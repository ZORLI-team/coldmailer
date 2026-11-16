/**
 * What this feature adds to others' registries (`src/http/routes/index.ts`
 * installs both): the coordinator's `workspace.archived` handler stops the
 * workspace's connected mailboxes (T-022, AC-F012-2), and a provider app's
 * health counts the mailboxes connected through it (AC-F017-4).
 */
import type { Id } from "@ce/core/ids";
import type { MailboxLister } from "../../objects/mailbox-coordinator/archive.ts";
import type { MailboxCounter } from "../provider-apps/index.ts";
import { countByApp, listConnected } from "./store.ts";

export const mailboxLister: MailboxLister = Object.freeze({
  name: "mailboxes",
  async list(db, workspaceId) {
    return (await listConnected(db, workspaceId)).map((row) => row.id as Id<"mbx">);
  },
} satisfies MailboxLister);

export const mailboxCounter: MailboxCounter = Object.freeze({
  name: "mailboxes",
  count: countByApp,
} satisfies MailboxCounter);
