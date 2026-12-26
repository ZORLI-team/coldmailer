/**
 * One delivery (AC-F048-1): the body is the event's envelope without its
 * actor and correlation (ids, never content), posted to the endpoint with
 * the signed headers. A 2xx answer within WEBHOOK_OUT_TIMEOUT_SECONDS
 * delivers it (`webhook.delivered`); anything else is tried again on the
 * retry schedule until WEBHOOK_OUT_MAX_HOURS have passed, then it fails
 * (`webhook.failed`). The outcome's changes go into the caller's batch:
 * the event handler's, or the retry job's and replay's own.
 */
import { WEBHOOK_OUT_TIMEOUT_SECONDS } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  eq,
  webhookDeliveries,
  webhookRetries,
  type Database,
  type Row,
  type ScopedQuery,
} from "@ce/db";
import type { WebhookContext } from "./context.ts";
import type { EndpointRow } from "./endpoints.ts";
import { giveUpAt, nextAttemptAt, secretNameOf, subjectOf } from "./model.ts";
import { signedHeaders } from "./signing.ts";

export type DeliveryRow = Row<typeof webhookDeliveries>;

/** The JSON body of a delivery: the event's id, type, version, time, workspace, subject and ids. */
export function bodyOf(
  event: Pick<
    EventEnvelope,
    "id" | "type" | "version" | "occurredAt" | "workspaceId" | "subject" | "payload"
  >,
) {
  return JSON.stringify({
    id: event.id,
    type: event.type,
    version: event.version,
    occurredAt: new Date(event.occurredAt).toISOString(),
    workspaceId: event.workspaceId,
    subject: event.subject,
    payload: event.payload,
  });
}

export interface NewDelivery {
  eventId: string;
  eventType: string;
  body: string;
  replayOf?: string;
  replayedBy?: string;
}

/** A delivery row to insert, not yet attempted. */
export function newDelivery(context: WebhookContext, endpoint: EndpointRow, input: NewDelivery) {
  const now = context.runtime.now();
  return {
    id: context.runtime.newId("dlv"),
    endpointId: endpoint.id,
    eventId: input.eventId,
    eventType: input.eventType,
    body: input.body,
    status: "pending" as const,
    attempts: 0,
    responseStatus: null,
    error: null,
    lastAttemptAt: null,
    nextAttemptAt: now,
    giveUpAt: giveUpAt(now),
    deliveredAt: null,
    replayOf: input.replayOf ?? null,
    replayedBy: input.replayedBy ?? null,
  };
}

export type Attempted = Pick<
  DeliveryRow,
  "id" | "endpointId" | "eventId" | "eventType" | "body" | "attempts" | "giveUpAt" | "replayOf"
>;

export interface AttemptOutcome {
  ok: boolean;
  responseStatus: number | null;
  /** A stable code: `http_<status>`, `timeout`, `unreachable` or the vault's code. */
  error: string | null;
}

/** Posts the delivery once, signed with the endpoint's secret. Never throws. */
export async function attempt(
  context: WebhookContext,
  workspaceId: Id<"ws">,
  endpoint: EndpointRow,
  delivery: Attempted,
): Promise<AttemptOutcome> {
  try {
    const secret = (
      await context.vault.forWorkspace(workspaceId).get(secretNameOf(endpoint.id))
    ).reveal();
    const headers = await signedHeaders(
      secret,
      { ...delivery, deliveryId: delivery.id },
      context.runtime.now(),
    );
    const response = await context.fetch(endpoint.url, {
      method: "POST",
      headers,
      body: delivery.body,
      redirect: "manual",
      signal: AbortSignal.timeout(WEBHOOK_OUT_TIMEOUT_SECONDS * MS_PER_SECOND),
    });
    await response.body?.cancel();
    const ok = response.ok;
    return {
      ok,
      responseStatus: response.status,
      error: ok ? null : `http_${String(response.status)}`,
    };
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))
      return { ok: false, responseStatus: null, error: "timeout" };
    const { code } = toAppError(error);
    const known = code !== "internal.unexpected";
    return {
      ok: false,
      responseStatus: null,
      error: known ? code.replace(/\./g, "_") : "unreachable",
    };
  }
}

/** Where a delivery's outcome is written: a handler's batch, or a unit of work. */
export interface OutcomeSink {
  add(query: ScopedQuery<unknown>): void;
  event(
    type: "webhook.delivered" | "webhook.failed",
    subject: string,
    payload: Record<string, unknown>,
  ): void;
}

/** Writes the outcome of an attempt: delivered, waiting for a retry, or failed. */
export function settle(
  db: Database,
  workspaceId: Id<"ws">,
  delivery: Attempted,
  outcome: AttemptOutcome,
  now: number,
  sink: OutcomeSink,
  failure: "gave_up" | "endpoint_disabled" = "gave_up",
): DeliveryRow["status"] {
  // An endpoint that is off was not posted to (CR-223).
  const posted = failure !== "endpoint_disabled";
  const attempts = delivery.attempts + (posted ? 1 : 0);
  const next =
    outcome.ok || failure !== "gave_up" ? null : nextAttemptAt(attempts, now, delivery.giveUpAt);
  const status = outcome.ok ? "delivered" : next === null ? "failed" : "retrying";
  const repository = db.forWorkspace(workspaceId);
  sink.add(
    repository.update(
      webhookDeliveries,
      {
        status,
        attempts,
        responseStatus: outcome.responseStatus,
        error: outcome.error,
        ...(posted ? { lastAttemptAt: now } : {}),
        nextAttemptAt: next,
        deliveredAt: outcome.ok ? now : null,
      },
      eq(webhookDeliveries.id, delivery.id),
    ),
  );
  const instance = db.forInstance();
  sink.add(instance.delete(webhookRetries, eq(webhookRetries.deliveryId, delivery.id)));
  if (next !== null)
    sink.add(
      instance.insert(webhookRetries, {
        deliveryId: delivery.id,
        deliveryWorkspaceId: workspaceId,
        dueAt: next,
      }),
    );
  const payload = {
    deliveryId: delivery.id,
    endpointId: delivery.endpointId,
    eventId: delivery.eventId,
    attempts,
    responseStatus: outcome.responseStatus,
    replay: delivery.replayOf !== null,
  };
  if (status === "delivered")
    sink.event("webhook.delivered", subjectOf(delivery.endpointId), payload);
  if (status === "failed")
    sink.event("webhook.failed", subjectOf(delivery.endpointId), {
      ...payload,
      reason: failure,
      error: outcome.error,
    });
  return status;
}
