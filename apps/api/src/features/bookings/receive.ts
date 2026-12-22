/**
 * Receiving a scheduling tool's delivery (CR-158): the signature is checked
 * with the connection's own secret before the body is parsed (CL-SEC-03),
 * then the notice is recorded. The answer never says whether the workspace
 * knows the person who booked. An archived workspace, or a connection that
 * was removed, answers 404, which makes Calendly stop.
 */
import { schedulingAdapters } from "@ce/adapters/scheduling";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { bookingConnections, eq } from "@ce/db";
import { isWorkspaceActive } from "../../platform/provisioning/directory.ts";
import { findConnection, signingSecretName } from "./connections.ts";
import type { BookingContext } from "./context.ts";
import { BOOKING_ERRORS } from "./errors.ts";
import { recordNotice, type RecordOutcome } from "./record.ts";

export interface DeliveryRequest {
  readonly workspaceId: Id<"ws">;
  readonly connectionId: string;
  readonly correlationId: string;
  readonly headers: Headers;
  readonly body: string;
}

export async function receiveBooking(
  context: BookingContext,
  request: DeliveryRequest,
): Promise<RecordOutcome> {
  const { runtime, logger } = context;
  const { workspaceId, connectionId } = request;
  const connection = await findConnection(runtime.db, workspaceId, connectionId);
  if (connection === null || !(await isWorkspaceActive(runtime.db, workspaceId)))
    throw new AppError(BOOKING_ERRORS.notFound, { details: { id: connectionId } });
  const adapter = schedulingAdapters[connection.provider];
  const secret = await context.vault.forWorkspace(workspaceId).get(signingSecretName(connectionId));
  const check = await adapter.verify({
    body: request.body,
    headers: request.headers,
    secret: secret.reveal(),
    now: runtime.now(),
  });
  if (check !== "valid") {
    logger.warn("booking delivery refused", { connectionId, reason: check });
    throw new AppError(BOOKING_ERRORS.unverified, { details: { reason: check } });
  }
  const notice = adapter.read(request.body);
  const { correlationId } = request;
  const outcome = await recordNotice(
    { runtime, logger, workspaceId, connection, correlationId },
    notice,
  );
  await runtime.db.batch([
    runtime.db
      .forWorkspace(workspaceId)
      .update(
        bookingConnections,
        { lastReceivedAt: runtime.now() },
        eq(bookingConnections.id, connectionId),
      ),
  ]);
  logger.info("booking delivery received", { connectionId, outcome });
  return outcome;
}
