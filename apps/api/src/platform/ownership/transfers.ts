/**
 * Member-leave transfers (AC-F013-3). When a member leaves, everything they
 * own waits for a new owner (`awaiting_transfer`): their mailboxes are
 * disconnected and their personal items are seen by no one. An admin picks
 * who receives them; mailboxes then await reconnection by the new owner
 * (`awaiting_reconnection`), everything else is active again. A member who
 * comes back before the transfer takes their own items back the same way.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  auditLog,
  eq,
  inArray,
  notInArray,
  resourceScopes,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { OWNERSHIP_ERRORS } from "./errors.ts";
import { RESOURCE_TYPE_KEYS, RESOURCE_TYPES } from "./resource-types.ts";
import type { ResourceRow } from "./store.ts";

const RECONNECTING = RESOURCE_TYPE_KEYS.filter((key) => RESOURCE_TYPES[key].reconnects);

/** Everything `userId` owns in the workspace now waits for a new owner. */
export function departureOf(
  repository: ScopedRepository,
  userId: string,
): ScopedQuery<ResourceRow[]> {
  return repository.update(
    resourceScopes,
    { state: "awaiting_transfer" },
    and(
      eq(resourceScopes.ownerId, userId),
      inArray(resourceScopes.state, ["active", "awaiting_reconnection"]),
    ),
  );
}

/**
 * Gives `from`'s items that wait for a new owner to `to` (who may be `from`
 * coming back): mailboxes await reconnection, the rest are active.
 */
export function handOver(
  repository: ScopedRepository,
  from: string,
  to: string,
): [ScopedQuery<ResourceRow[]>, ScopedQuery<ResourceRow[]>] {
  const waiting = and(
    eq(resourceScopes.ownerId, from),
    eq(resourceScopes.state, "awaiting_transfer"),
  );
  return [
    repository.update(
      resourceScopes,
      { ownerId: to, state: "awaiting_reconnection" },
      and(waiting, inArray(resourceScopes.resourceType, RECONNECTING)),
    ),
    repository.update(
      resourceScopes,
      { ownerId: to, state: "active" },
      and(waiting, notInArray(resourceScopes.resourceType, RECONNECTING)),
    ),
  ];
}

export interface TransferRequest {
  readonly fromUserId: string;
  readonly toUserId: string;
  /** The admin who picked the recipient. */
  readonly actor: string;
  readonly correlationId: Id<"cor">;
}

/** Refuses a recipient who is the leaver, or who left with items still waiting. */
export function assertRecipient(request: TransferRequest, recipientLeft: boolean): void {
  if (request.toUserId === request.fromUserId || recipientLeft)
    throw new AppError(OWNERSHIP_ERRORS.invalidRecipient, {
      details: { toUserId: request.toUserId },
    });
}

/** The batch that hands `from`'s waiting items to `to`, audited. */
export function transferQueries(repository: ScopedRepository, request: TransferRequest) {
  const [mailboxes, others] = handOver(repository, request.fromUserId, request.toUserId);
  const audit = repository.insert(auditLog, {
    actor: request.actor,
    action: "ownership.transferred",
    subject: `member:${request.fromUserId}`,
    before: { ownerId: request.fromUserId },
    after: { ownerId: request.toUserId },
    correlationId: request.correlationId,
  });
  return [mailboxes, others, audit] as const;
}
