/**
 * Reading endpoints and the delivery log (AC-F048-2): an endpoint's
 * deliveries, newest first, WEBHOOK_DELIVERIES_PAGE_SIZE at a time (a
 * delivery id as the cursor), without the bodies sent.
 */
import { WEBHOOK_DELIVERIES_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { and, desc, eq, lt, webhookDeliveries, type Database } from "@ce/db";
import type { DeliveryRow } from "./deliveries.ts";
import type { EndpointRow } from "./endpoints.ts";

export function endpointView(row: EndpointRow) {
  return {
    id: row.id,
    url: row.url,
    description: row.description,
    events: row.events,
    enabled: row.status === "active",
    failingSince: row.failingSince,
    disabledReason: row.disabledReason,
    secretLast4: row.secretLast4,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
  };
}

export function deliveryView(row: DeliveryRow) {
  return {
    id: row.id,
    endpointId: row.endpointId,
    eventId: row.eventId,
    eventType: row.eventType,
    status: row.status,
    attempts: row.attempts,
    responseStatus: row.responseStatus,
    error: row.error,
    createdAt: row.createdAt,
    lastAttemptAt: row.lastAttemptAt,
    nextAttemptAt: row.nextAttemptAt,
    deliveredAt: row.deliveredAt,
    replayOf: row.replayOf,
  };
}

export async function listDeliveries(
  db: Database,
  workspaceId: Id<"ws">,
  endpointId: string,
  before: string | undefined,
) {
  const where = and(
    eq(webhookDeliveries.endpointId, endpointId),
    before === undefined ? undefined : lt(webhookDeliveries.id, before),
  );
  const rows = await db.forWorkspace(workspaceId).select(webhookDeliveries, {
    where,
    orderBy: [desc(webhookDeliveries.id)],
    limit: WEBHOOK_DELIVERIES_PAGE_SIZE + 1,
  });
  const page = rows.slice(0, WEBHOOK_DELIVERIES_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    items: page.map(deliveryView),
    next: rows.length > WEBHOOK_DELIVERIES_PAGE_SIZE && last !== undefined ? last.id : null,
  };
}
