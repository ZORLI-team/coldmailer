/**
 * An endpoint's health (CR-139). Every attempt that fails marks the endpoint
 * failing since its first failure in a row, and a success clears it. While
 * it fails, the event handler does not post to it from the shared event
 * queue (a slow endpoint would hold up every other event's handlers): its
 * new deliveries wait for the retry job, a minute away at most. An endpoint
 * that has failed for WEBHOOK_OUT_MAX_HOURS is turned off (`failing`), with
 * an audit entry; turning it on again clears both.
 */
import { WEBHOOK_OUT_MAX_HOURS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { and, auditLog, eq, webhookEndpoints, type Database, type ScopedQuery } from "@ce/db";
import type { AttemptOutcome } from "./deliveries.ts";
import type { EndpointRow } from "./endpoints.ts";
import { subjectOf } from "./model.ts";

const SYSTEM = "system";

export type EndpointHealth = Pick<EndpointRow, "id" | "status" | "failingSince">;

/** Whether new deliveries to the endpoint should wait for the retry job. */
export function isFailing(endpoint: Pick<EndpointRow, "failingSince">): boolean {
  return endpoint.failingSince !== null;
}

/** The writes an attempt's outcome makes to its endpoint; none when nothing changes. */
export function healthAfter(
  db: Database,
  workspaceId: Id<"ws">,
  endpoint: EndpointHealth,
  outcome: Pick<AttemptOutcome, "ok">,
  at: { readonly now: number; readonly correlationId: string },
): ScopedQuery<unknown>[] {
  const repository = db.forWorkspace(workspaceId);
  const where = eq(webhookEndpoints.id, endpoint.id);
  if (outcome.ok)
    return endpoint.failingSince === null
      ? []
      : [repository.update(webhookEndpoints, { failingSince: null }, where)];
  const failingSince = endpoint.failingSince ?? at.now;
  if (endpoint.status !== "active" || at.now - failingSince < WEBHOOK_OUT_MAX_HOURS * MS_PER_HOUR)
    return endpoint.failingSince === null
      ? [repository.update(webhookEndpoints, { failingSince }, where)]
      : [];
  return [
    repository.update(
      webhookEndpoints,
      { status: "disabled", disabledReason: "failing", failingSince },
      and(where, eq(webhookEndpoints.status, "active")),
    ),
    repository.insert(auditLog, {
      actor: SYSTEM,
      action: "webhook.turned_off",
      subject: subjectOf(endpoint.id),
      before: { status: "active" },
      after: { status: "disabled", reason: "failing", failingSince },
      correlationId: at.correlationId,
    }),
  ];
}
