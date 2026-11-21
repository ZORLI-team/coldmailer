/**
 * Reaching a mailbox's coordinator: one Durable Object per mailbox, named by
 * the mailbox id (docs/ARCHITECTURE.md, Long-running and ordered work). The
 * binding is `MAILBOX_COORDINATOR` in apps/api/wrangler.jsonc.
 */
import type { Id } from "@ce/core/ids";
import type { MailboxCoordinator } from "./index.ts";

export interface CoordinatorBindings {
  MAILBOX_COORDINATOR: DurableObjectNamespace<MailboxCoordinator>;
}

export function coordinatorFor(
  namespace: DurableObjectNamespace<MailboxCoordinator>,
  mailboxId: Id<"mbx">,
): DurableObjectStub<MailboxCoordinator> {
  return namespace.get(namespace.idFromName(mailboxId));
}
