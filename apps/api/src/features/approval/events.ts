/**
 * Approval's events (F-030): `draft.approved`, `draft.discarded`,
 * `draft.released`, `draft.approval_reminded` and `draft.approval_escalated`,
 * registered in `@ce/core/events` (topic `send`). Payloads carry ids,
 * versions, times and reasons only. The discard reasons are kept here as
 * well; `catalog.test.ts` keeps them identical to the catalog's.
 */
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { EventRuntime } from "../../events/runtime.ts";
import type { DraftRow } from "./store.ts";

export const DISCARD_REASONS = Object.freeze(["person", "suppressed", "superseded"] as const);
export type DiscardReason = (typeof DISCARD_REASONS)[number];

export interface EventScope {
  readonly runtime: Pick<EventRuntime, "newId" | "now">;
  readonly workspaceId: Id<"ws">;
  readonly actor: string;
  readonly correlationId: string;
  readonly causationId?: Id<"evt"> | null;
}

/** The ids every approval event carries. */
export function draftIds(draft: Pick<DraftRow, "id" | "threadId" | "mailboxId">) {
  return {
    draftId: draft.id as Id<"drf">,
    threadId: draft.threadId as Id<"thr">,
    mailboxId: draft.mailboxId as Id<"mbx">,
  };
}

/** An approval event about `draft`, subject `draft:<id>`. */
export function draftEvent(
  scope: EventScope,
  type: string,
  draft: Pick<DraftRow, "id" | "threadId" | "mailboxId">,
  payload: Record<string, unknown>,
): EventEnvelope {
  return createEvent(
    getEvent(type),
    {
      workspaceId: scope.workspaceId,
      subject: `draft:${draft.id}`,
      actor: scope.actor,
      correlationId: scope.correlationId,
      causationId: scope.causationId ?? null,
      payload: { ...draftIds(draft), ...payload },
    },
    { newId: scope.runtime.newId, now: scope.runtime.now },
  );
}
