/**
 * `workspace.archived` (CR-123, DATA-2): an archived workspace keeps no live
 * way into anyone's mail. Each of its mailboxes is retired as its owner's
 * removal would: the coordinator stops, its OAuth tokens are revoked at the
 * provider when it answers, every secret is wiped from the vault and the
 * mailbox is marked removed, with an audit entry and `credential.removed`,
 * acted by the system. The workspace's other data stays until a retention
 * period is agreed (docs/reviews/2026-11-22-audit.md, DATA-2).
 *
 * Idempotent: only mailboxes not yet removed are retired; a retry after a
 * failure picks up the rest.
 */
import { EVENT_CATALOG, type EventEnvelope } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { isNull, mailboxes } from "@ce/db";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import type { CoordinatorBindings } from "../../objects/mailbox-coordinator/client.ts";
import { setupSecretsOf } from "../../platform/setup/index.ts";
import { createVault } from "../../platform/vault/index.ts";
import type { MailboxesContext } from "./context.ts";
import { oauthConnectors } from "./oauth/connector.ts";
import { retireMailbox } from "./remove.ts";
import { mailServerTesters } from "./smtp/tester.ts";

export const MAILBOXES_ARCHIVED_HANDLER = "mailboxes.workspace_archived";

/** The actor of a change the system makes on its own. */
const SYSTEM = "system";

/** Retires each mailbox of the workspace not yet removed; answers how many. */
export async function retireWorkspaceMailboxes(
  context: MailboxesContext,
  workspaceId: Id<"ws">,
  correlationId: Id<"cor">,
): Promise<number> {
  const rows = await context.runtime.db
    .forWorkspace(workspaceId)
    .select(mailboxes, { where: isNull(mailboxes.removedAt) });
  for (const row of rows)
    await retireMailbox(context, { workspaceId, userId: SYSTEM, correlationId }, row);
  return rows.length;
}

type ArchiveBindings = CoordinatorBindings &
  Parameters<typeof createEventRuntime>[0] & { readonly CACHE: KVNamespace };

async function workerBindings(): Promise<ArchiveBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

function contextOf(env: ArchiveBindings, logger: Logger): MailboxesContext {
  const runtime = createEventRuntime(env);
  const { MASTER_KEY } = setupSecretsOf(env);
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger,
    coordinators: env.MAILBOX_COORDINATOR,
    kv: env.CACHE,
    connectors: oauthConnectors,
    testers: mailServerTesters,
    // Retiring starts no sign-in, so no callback address is needed.
    redirectUri: "",
  });
}

export function mailboxesRetirer(
  bindings: () => Promise<ArchiveBindings> = workerBindings,
): EventHandler {
  return Object.freeze({
    name: MAILBOXES_ARCHIVED_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { workspaceId } = parseWith(EVENT_CATALOG.workspaceArchived.schema, event.payload, {
        source: "workspace.archived payload",
      });
      const retired = await retireWorkspaceMailboxes(
        contextOf(await bindings(), context.logger),
        workspaceId,
        event.correlationId as Id<"cor">,
      );
      if (retired > 0) context.logger.info("mailboxes retired with the workspace", { retired });
    },
  } satisfies EventHandler);
}
