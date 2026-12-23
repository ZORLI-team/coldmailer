/**
 * The coordinator's events (F-021, docs/REFERENCE.md Token lifecycle):
 * `credential.refreshed`, `credential.refresh_failed`, `credential.revoked`,
 * `mailbox.health_changed`, `mailbox.paused` and `mailbox.resumed`, each
 * about one mailbox (subject `mailbox:<id>`), in the mailbox's workspace,
 * carrying ids and small facts only.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { EventRuntime } from "../../events/runtime.ts";
import type { CoordinatorState, MailboxHealth } from "./state.ts";
import { COORDINATOR_ACTOR } from "./tokens.ts";

export const COORDINATOR_EVENTS = Object.freeze({
  refreshed: "credential.refreshed",
  refreshFailed: "credential.refresh_failed",
  revoked: "credential.revoked",
  healthChanged: "mailbox.health_changed",
  paused: "mailbox.paused",
  resumed: "mailbox.resumed",
} as const);

/** `mailbox.paused` is version 2 since CR-168, which adds why else a mailbox pauses. */
const PAUSED_VERSION = 2;

type CoordinatorEventType = (typeof COORDINATOR_EVENTS)[keyof typeof COORDINATOR_EVENTS];

/** Why the coordinator acts: the chain it belongs to. */
export interface Cause {
  readonly correlationId: string;
  readonly causationId: Id<"evt"> | null;
}

export function mailboxEvent(
  runtime: Pick<EventRuntime, "newId" | "now">,
  state: Pick<CoordinatorState, "mailboxId" | "workspaceId">,
  cause: Cause,
  type: CoordinatorEventType,
  payload: Record<string, unknown>,
): EventInput {
  return createEvent(
    getEvent(type, type === COORDINATOR_EVENTS.paused ? PAUSED_VERSION : 1),
    {
      workspaceId: state.workspaceId,
      correlationId: cause.correlationId,
      causationId: cause.causationId,
      subject: `mailbox:${state.mailboxId}`,
      actor: COORDINATOR_ACTOR,
      payload: { mailboxId: state.mailboxId, ...payload },
    },
    { newId: runtime.newId, now: runtime.now },
  );
}

/** `mailbox.health_changed` when the health moves; nothing when it stays. */
export function healthEvents(
  runtime: Pick<EventRuntime, "newId" | "now">,
  before: Pick<CoordinatorState, "health">,
  after: Pick<CoordinatorState, "mailboxId" | "workspaceId" | "health">,
  cause: Cause,
): EventInput[] {
  if (before.health === after.health) return [];
  const previousHealth: MailboxHealth = before.health;
  return [
    mailboxEvent(runtime, after, cause, COORDINATOR_EVENTS.healthChanged, {
      health: after.health,
      previousHealth,
    }),
  ];
}
