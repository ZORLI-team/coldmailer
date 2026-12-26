/**
 * The health of a mailbox read with a password (CR-221). No token is
 * refreshed for it, so nothing but its reading notices a changed password:
 * two reads in a row refused at the sign-in make it Reconnect needed, and a
 * read that works makes it healthy again. The row and
 * `mailbox.health_changed` commit together, once per change, and the owner
 * is told from the event (`notifications`).
 */
import { createEvent, getEvent } from "@ce/core/events";
import { eq, mailboxes } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { CatchUpRequest } from "../../objects/mailbox-coordinator/pacing/catch-up.ts";
import type { MailboxRow } from "../mailboxes/store.ts";

type PasswordHealth = "healthy" | "reconnect_needed";

/** Keeps what a read said about the sign-in; nothing for a mailbox with tokens. */
export async function passwordHealth(
  request: Pick<
    CatchUpRequest,
    "runtime" | "logger" | "workspaceId" | "mailboxId" | "correlationId" | "causationId"
  >,
  row: Pick<MailboxRow, "provider" | "health">,
  health: PasswordHealth,
): Promise<void> {
  const previousHealth = row.health ?? "healthy";
  if (row.provider !== "smtp" || previousHealth === health) return;
  const { runtime, logger, workspaceId, mailboxId, correlationId, causationId } = request;
  const repository = runtime.db.forWorkspace(workspaceId);
  const uow = repository.unitOfWork();
  uow.add(repository.update(mailboxes, { health }, eq(mailboxes.id, mailboxId)));
  const event = createEvent(
    getEvent("mailbox.health_changed", 1),
    {
      workspaceId,
      subject: `mailbox:${mailboxId}`,
      actor: null,
      correlationId,
      causationId,
      payload: { mailboxId, health, previousHealth },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  await commitAndDispatch(runtime, uow, [event], logger);
}
