/**
 * Reading endpoints and the delivery log (AC-F048-2): an endpoint's
 * deliveries, newest first, WEBHOOK_DELIVERIES_PAGE_SIZE at a time (a
 * delivery id as the cursor), without the bodies sent.
 */
import { WEBHOOK_DELIVERIES_PAGE_SIZE } from "@ce/core/constants";
import { idPattern, type Id } from "@ce/core/ids";
import { and, eq, webhookDeliveries, type Database } from "@ce/db";
import type { DeliveryRow } from "./deliveries.ts";
import type { EndpointRow } from "./endpoints.ts";
import { afterValue, byCreation, defineList, type ListRead } from "../../http/lists/index.ts";
import { z } from "@hono/zod-openapi";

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

/** An endpoint's deliveries, newest first. */
export const DELIVERIES = defineList({
  sorts: byCreation(webhookDeliveries.id),
  defaultSort: "-createdAt",
  filters: {},
  pageSize: WEBHOOK_DELIVERIES_PAGE_SIZE,
  legacy: afterValue("before", z.string().regex(idPattern("dlv"))),
});

export async function listDeliveries(
  db: Database,
  workspaceId: Id<"ws">,
  endpointId: string,
  read: ListRead<string>,
) {
  const found = await db.forWorkspace(workspaceId).select(webhookDeliveries, {
    ...read,
    where: and(eq(webhookDeliveries.endpointId, endpointId), read.where),
  });
  const { rows, ...next } = read.pageOf(found);
  return { items: rows.map(deliveryView), ...next };
}
