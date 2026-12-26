/**
 * Whether a mailbox may sync or send (AC-F012-2, CR-027, CR-028): its
 * workspace is active (not archived), the mailbox is connected (not
 * removed), and its ownership state is `active` (not waiting for a new owner
 * or for its owner to reconnect it). The sync and send features (T-025,
 * T-026, T-030, T-031) ask `usableMailbox` before acting.
 */
import { AppError, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { findResource } from "../../platform/ownership/index.ts";
import { isWorkspaceActive } from "../../platform/provisioning/directory.ts";
import { MAILBOX_ERRORS } from "./errors.ts";
import { MAILBOX_RESOURCE } from "./model.ts";
import { findMailbox, type MailboxRow } from "./store.ts";

export async function usableMailbox(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<MailboxRow> {
  if (!(await isWorkspaceActive(db, workspaceId)))
    throw new AppError(MAILBOX_ERRORS.workspaceInactive);
  const mailbox = await findMailbox(db, workspaceId, mailboxId);
  const owner =
    mailbox === null
      ? null
      : await findResource(db, workspaceId, {
          resourceType: MAILBOX_RESOURCE,
          resourceId: mailboxId,
        });
  if (mailbox === null || owner?.state !== "active")
    throw new AppError(MAILBOX_ERRORS.notUsable, { details: { mailboxId } });
  return mailbox;
}

/** The mailbox when it may sync and send, or null when `usableMailbox` refuses it. */
export async function usableOrNull(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<MailboxRow | null> {
  try {
    return await usableMailbox(db, workspaceId, mailboxId);
  } catch (error) {
    if (isAppError(error)) return null;
    throw error;
  }
}

/** Whether its provider still lets the mailbox in, as far as its last known health says. */
export const isSignedIn = ({ health }: Pick<MailboxRow, "health">): boolean =>
  health !== "reconnect_needed" && health !== "stopped";
