/**
 * Adding an address to the account-wide suppression list (AC-F023-2,
 * AC-F023-3, AC-F023-4). The instance row (hash only), `contact.suppressed`
 * and, when the recipient asked, `unsubscribe.received` commit in one batch
 * under the workspace the request came from. An address already on the list
 * changes nothing and emits nothing: the first reason stays, and the
 * enrolments were stopped when it was first suppressed. Callers: the
 * unsubscribe routes (`/u/{token}`), triage for unsubscribe replies (T-033),
 * bounces (T-031) and deleting a person (T-065).
 */
import { CORE_ERRORS, isAppError } from "@ce/core/errors";
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { suppressions, type SuppressionReason } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { addressHashOf, type AddressHash } from "./address.ts";
import { suppressionOf } from "./check.ts";

export type UnsubscribeSource = "one_click" | "confirm_page" | "reply";
export type SuppressOutcome = "suppressed" | "already_suppressed";

export interface SuppressRequest {
  /** The workspace the request came from; the suppression holds in every workspace. */
  workspaceId: Id<"ws">;
  addressHash: AddressHash;
  reason: SuppressionReason;
  /** The workspace's contact, when the caller knows it. */
  contactId: Id<"ct"> | null;
  /** Set when the recipient asked to stop: recorded as `unsubscribe.received`. */
  unsubscribe: { source: UnsubscribeSource; messageId: Id<"msg"> | null } | null;
  /** Who caused it: a user id, or null for the recipient or the system. */
  actor: string | null;
  correlationId: string;
  causationId?: string | null;
}

export interface SuppressContext {
  runtime: EventRuntime;
  logger: Logger;
}

function eventsOf(runtime: EventRuntime, request: SuppressRequest): EventInput[] {
  const envelope = {
    workspaceId: request.workspaceId,
    subject: `suppression:${request.addressHash}`,
    actor: request.actor,
    correlationId: request.correlationId,
    causationId: request.causationId ?? null,
  };
  const options = { newId: runtime.newId, now: runtime.now };
  const events: EventInput[] = [];
  if (request.unsubscribe !== null)
    events.push(
      createEvent(
        getEvent("unsubscribe.received", 1),
        {
          ...envelope,
          payload: {
            addressHash: request.addressHash,
            source: request.unsubscribe.source,
            messageId: request.unsubscribe.messageId,
          },
        },
        options,
      ),
    );
  events.push(
    createEvent(
      getEvent("contact.suppressed", 1),
      {
        ...envelope,
        payload: {
          addressHash: request.addressHash,
          reason: request.reason,
          contactId: request.contactId,
        },
      },
      options,
    ),
  );
  return events;
}

function isConflict(error: unknown): boolean {
  return isAppError(error) && error.code === CORE_ERRORS.conflict.code;
}

/** Suppresses the address hash everywhere; says whether it was already suppressed. */
export async function suppress(
  context: SuppressContext,
  request: SuppressRequest,
): Promise<SuppressOutcome> {
  const { runtime, logger } = context;
  const fields = { workspaceId: request.workspaceId, reason: request.reason };
  if ((await suppressionOf(runtime.db, request.addressHash)) !== null) {
    logger.info("address already suppressed", { ...fields, outcome: "already_suppressed" });
    return "already_suppressed";
  }
  const uow = runtime.db.forWorkspace(request.workspaceId).unitOfWork();
  uow.add(
    runtime.db.forInstance().insert(suppressions, {
      addressHash: request.addressHash,
      reason: request.reason,
      sourceWorkspaceId: request.workspaceId,
      suppressedAt: runtime.now(),
    }),
  );
  try {
    await commitAndDispatch(runtime, uow, eventsOf(runtime, request), logger);
  } catch (error) {
    // Suppressed by another request between the check and the write.
    if (!isConflict(error)) throw error;
    logger.info("address already suppressed", { ...fields, outcome: "already_suppressed" });
    return "already_suppressed";
  }
  logger.info("address suppressed", { ...fields, outcome: "suppressed" });
  return "suppressed";
}

/** `suppress` for a plain address, which is hashed first and never stored. */
export async function suppressAddress(
  context: SuppressContext,
  request: Omit<SuppressRequest, "addressHash"> & { address: string },
): Promise<SuppressOutcome> {
  const { address, ...rest } = request;
  return suppress(context, { ...rest, addressHash: await addressHashOf(address) });
}
