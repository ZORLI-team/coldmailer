/**
 * `workspace.archived` (AC-F012-2, CR-027): the coordinators of the
 * workspace's mailboxes stop refreshing tokens and checking health. Every
 * refresh also asks `isWorkspaceActive` first, so a coordinator this handler
 * misses stops at its next alarm.
 *
 * The mailboxes table belongs to the mailbox feature (T-023), which lists a
 * workspace's mailboxes here with `workspaceMailboxes.define(...)`; until
 * then the handler finds none. Stopping twice changes nothing, and the
 * runtime marks the event handled once (CL-EVENT-03); a coordinator that
 * cannot be reached makes the handler retry.
 */
import { EVENT_CATALOG, type EventEnvelope } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import type { Database } from "@ce/db";
import type { EventHandler } from "../../events/registry.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { coordinatorFor, type CoordinatorBindings } from "./client.ts";

export const ARCHIVED_HANDLER = "mailbox_coordinator.workspace_archived";

export interface MailboxLister {
  /** Stable name, such as `mailboxes`. */
  readonly name: string;
  /** The ids of the workspace's mailboxes that have a coordinator. */
  list(db: Database, workspaceId: Id<"ws">): Promise<readonly Id<"mbx">[]>;
}

export interface WorkspaceMailboxes {
  /** Adds a lister; answers a function that removes it again. */
  define(lister: MailboxLister): () => void;
  list(db: Database, workspaceId: Id<"ws">): Promise<Id<"mbx">[]>;
}

export function createWorkspaceMailboxes(): WorkspaceMailboxes {
  const listers = new Map<string, MailboxLister>();
  return Object.freeze({
    define(lister: MailboxLister) {
      listers.set(lister.name, lister);
      return () => {
        if (listers.get(lister.name) === lister) listers.delete(lister.name);
      };
    },
    async list(db: Database, workspaceId: Id<"ws">) {
      const ids = new Set<Id<"mbx">>();
      for (const lister of listers.values())
        for (const id of await lister.list(db, workspaceId)) ids.add(id);
      return [...ids];
    },
  });
}

/** Where the coordinator finds a workspace's mailboxes. The mailbox feature adds its lister. */
export const workspaceMailboxes = createWorkspaceMailboxes();

async function workerBindings(): Promise<
  CoordinatorBindings & Parameters<typeof createEventRuntime>[0]
> {
  const { env } = await import("cloudflare:workers");
  return env;
}

export function coordinatorArchiver(
  mailboxes: WorkspaceMailboxes = workspaceMailboxes,
): EventHandler {
  return Object.freeze({
    name: ARCHIVED_HANDLER,
    async handle(event: EventEnvelope) {
      const { workspaceId } = parseWith(EVENT_CATALOG.workspaceArchived.schema, event.payload, {
        source: "workspace.archived payload",
      });
      const env = await workerBindings();
      const ids = await mailboxes.list(createEventRuntime(env).db, workspaceId);
      for (const mailboxId of ids)
        await coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId).stop({
          correlationId: event.correlationId,
          causationId: event.id,
        });
    },
  } satisfies EventHandler);
}
