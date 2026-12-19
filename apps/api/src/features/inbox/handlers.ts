/**
 * The inbox's event handlers (F-028), registered in
 * `src/events/handlers/index.ts`. Idempotent: their statements commit with
 * the processed mark, a message's search document is written once, and a
 * thread's row and counters are worked out from the source tables inside
 * the batch, so running twice changes nothing.
 *
 * - `thread.matched`: the message joins the thread's inbox row, counters and
 *   search index.
 * - `triage.completed`, `triage.needs_review`: the thread's label, Needs a
 *   look and "needs reply" follow the newest triage row.
 * - live updates, after those: the workspace's WorkspaceLive object tells
 *   the open inboxes that may see the thread (AC-F028-4). It waits for the
 *   index to commit (a retryable failure until then) and never fails the
 *   event when no inbox is open.
 */
import type { EventEnvelope } from "@ce/core/events";
import { AppError } from "@ce/core/errors";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, eq, processedEvents } from "@ce/db";
import { z } from "zod";
import type { WorkerBindings } from "../../config/env.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { liveFor, type LiveBindings } from "../../objects/workspace-live/client.ts";
import { INBOX_ERRORS } from "./errors.ts";
import { indexLabel, indexMessage } from "./indexing.ts";

export const INBOX_HANDLERS = Object.freeze({
  threadIndexed: "inbox.thread_indexed",
  labelIndexed: "inbox.label_indexed",
  liveNotified: "inbox.live_notified",
});

const threadPayload = z.object({
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
  messageId: idSchema("msg"),
});

type InboxBindings = WorkerBindings & LiveBindings;

async function bindings(): Promise<InboxBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

function targetOf(event: EventEnvelope) {
  return parseWith(threadPayload, event.payload, { source: `${event.type} payload` });
}

export function threadIndexer(): EventHandler {
  return Object.freeze({
    name: INBOX_HANDLERS.threadIndexed,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const target = targetOf(event);
      const { BLOBS } = await bindings();
      for (const query of await indexMessage(context.repository, BLOBS, target)) context.add(query);
    },
  } satisfies EventHandler);
}

export function labelIndexer(): EventHandler {
  return Object.freeze({
    name: INBOX_HANDLERS.labelIndexed,
    async handle(event: EventEnvelope, context: HandlerContext) {
      for (const query of await indexLabel(context.repository, targetOf(event))) context.add(query);
    },
  } satisfies EventHandler);
}

/** Which index handler a live update waits for, by event type. */
const INDEXED_BY: Readonly<Record<string, string>> = Object.freeze({
  "thread.matched": INBOX_HANDLERS.threadIndexed,
  "triage.completed": INBOX_HANDLERS.labelIndexed,
  "triage.needs_review": INBOX_HANDLERS.labelIndexed,
});

/** Events an open inbox hears about at once: nothing is indexed for them (CR-139: new drafts). */
const UNINDEXED: ReadonlySet<string> = new Set(["draft.created"]);

export function liveNotifier(): EventHandler {
  return Object.freeze({
    name: INBOX_HANDLERS.liveNotified,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const target = targetOf(event);
      const indexer = INDEXED_BY[event.type];
      if (indexer === undefined && !UNINDEXED.has(event.type)) return;
      if (indexer !== undefined) {
        const [indexed] = await context.repository.select(processedEvents, {
          where: and(eq(processedEvents.eventId, event.id), eq(processedEvents.handler, indexer)),
          limit: 1,
        });
        if (indexed === undefined)
          throw new AppError(INBOX_ERRORS.notIndexedYet, { details: { eventId: event.id } });
      }
      const workspaceId = event.workspaceId as Id<"ws">;
      try {
        const { WORKSPACE_LIVE } = await bindings();
        const told = await liveFor(WORKSPACE_LIVE, workspaceId).notify({
          threadId: target.threadId,
          mailboxId: target.mailboxId,
        });
        context.logger.info("inbox.live_notified", { told });
      } catch (error) {
        // Live updates are a convenience: an open inbox reloads on its next connect.
        context.logger.warn("inbox.live_unavailable", {
          code: error instanceof AppError ? error.code : "unknown",
        });
      }
    },
  } satisfies EventHandler);
}
