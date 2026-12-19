/**
 * Deliveries made outside an event handler (AC-F048-2): a person replays
 * any delivery (a new delivery of the same body and event id, marked as the
 * replay of the first), or sends a test delivery (`webhook.test`) to check
 * an endpoint. Each is tried at once and written with its outcome, a retry
 * when it failed, the endpoint's health and an audit entry in one batch.
 */
import { AppError } from "@ce/core/errors";
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import {
  auditLog,
  eq,
  webhookDeliveries,
  webhookRetries,
  type ScopedQuery,
  type UnitOfWork,
} from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { TEST_EVENT_TYPE } from "./catalog.ts";
import type { Change, WebhookContext } from "./context.ts";
import {
  attempt,
  bodyOf,
  newDelivery,
  settle,
  type DeliveryRow,
  type NewDelivery,
  type OutcomeSink,
} from "./deliveries.ts";
import { requireEndpoint, type EndpointRow } from "./endpoints.ts";
import { WEBHOOK_ERRORS } from "./errors.ts";
import { healthAfter } from "./health.ts";
import { subjectOf } from "./model.ts";
import { logExpiryEntry } from "./retention.ts";

export interface Emitter {
  readonly actor: string;
  readonly correlationId: string;
  /** The event that caused the delivery; null for a person's replay or test. */
  readonly causationId?: string | null;
}

/** A sink that adds to `uow` and collects the events for `commitAndDispatch`. */
export function unitSink(
  context: WebhookContext,
  workspaceId: Id<"ws">,
  uow: UnitOfWork,
  events: EventInput[],
  emitter: Emitter,
): OutcomeSink {
  const { newId, now } = context.runtime;
  return {
    add: (query) => {
      uow.add(query);
    },
    event: (type, subject, payload) => {
      events.push(
        createEvent(
          getEvent(type, 1),
          {
            workspaceId,
            subject,
            actor: emitter.actor,
            correlationId: emitter.correlationId,
            causationId: emitter.causationId ?? null,
            payload,
          },
          { newId, now },
        ),
      );
    },
  };
}

export async function requireDelivery(
  context: WebhookContext,
  workspaceId: Id<"ws">,
  id: string,
): Promise<DeliveryRow> {
  const [row] = await context.runtime.db
    .forWorkspace(workspaceId)
    .select(webhookDeliveries, { where: eq(webhookDeliveries.id, id) });
  if (row === undefined) throw new AppError(WEBHOOK_ERRORS.notFound, { details: { id } });
  return row;
}

/**
 * Makes the delivery, tries it once and writes it with its outcome, its
 * workspace's retention schedule (T-082) and `extra`, such as an audit
 * entry, in one batch; answers its status.
 */
export async function deliverOnce(
  context: WebhookContext,
  workspaceId: Id<"ws">,
  endpoint: EndpointRow,
  input: NewDelivery,
  emitter: Emitter,
  extra: (id: string) => ScopedQuery<unknown>[] = () => [],
) {
  const { db } = context.runtime;
  const delivery = newDelivery(context, endpoint, input);
  const outcome = await attempt(context, workspaceId, endpoint, delivery);
  const repository = db.forWorkspace(workspaceId);
  const uow = repository.unitOfWork();
  const events: EventInput[] = [];
  uow.add(repository.insert(webhookDeliveries, delivery));
  uow.add(logExpiryEntry(db, workspaceId, context.runtime.now()));
  const sink = unitSink(context, workspaceId, uow, events, emitter);
  const now = context.runtime.now();
  const status = settle(db, workspaceId, delivery, outcome, now, sink);
  const at = { now, correlationId: emitter.correlationId };
  for (const query of healthAfter(db, workspaceId, endpoint, outcome, at)) uow.add(query);
  for (const query of extra(delivery.id)) uow.add(query);
  await commitAndDispatch(context.runtime, uow, events, context.logger);
  return { id: delivery.id, status, error: outcome.error };
}

/**
 * Makes the delivery without trying it: it waits for the retry job, due now
 * (an endpoint that keeps failing, `health.ts`). Answers its id.
 */
export async function queueDelivery(
  context: WebhookContext,
  workspaceId: Id<"ws">,
  endpoint: EndpointRow,
  input: NewDelivery,
): Promise<string> {
  const { db } = context.runtime;
  const now = context.runtime.now();
  const delivery = { ...newDelivery(context, endpoint, input), status: "retrying" as const };
  await db.batch([
    db.forWorkspace(workspaceId).insert(webhookDeliveries, delivery),
    db.forInstance().insert(webhookRetries, {
      deliveryId: delivery.id,
      deliveryWorkspaceId: workspaceId,
      dueAt: now,
    }),
    logExpiryEntry(db, workspaceId, now),
  ]);
  return delivery.id;
}

async function deliverNow(
  context: WebhookContext,
  change: Change,
  endpoint: EndpointRow,
  input: NewDelivery,
  action: string,
): Promise<DeliveryRow> {
  if (endpoint.status !== "active")
    throw new AppError(WEBHOOK_ERRORS.endpointDisabled, { details: { id: endpoint.id } });
  const repository = context.runtime.db.forWorkspace(change.workspaceId);
  const { id } = await deliverOnce(
    context,
    change.workspaceId,
    endpoint,
    input,
    change,
    (deliveryId) => [
      repository.insert(auditLog, {
        actor: change.actor,
        action,
        subject: subjectOf(endpoint.id),
        before: null,
        after: { deliveryId, eventId: input.eventId, replayOf: input.replayOf ?? null },
        correlationId: change.correlationId,
      }),
    ],
  );
  return requireDelivery(context, change.workspaceId, id);
}

/** Sends the delivery again, now, with the same event id and body. */
export async function replayDelivery(context: WebhookContext, id: string, change: Change) {
  const original = await requireDelivery(context, change.workspaceId, id);
  const endpoint = await requireEndpoint(
    context.runtime.db,
    change.workspaceId,
    original.endpointId,
  );
  return deliverNow(
    context,
    change,
    endpoint,
    {
      eventId: original.eventId,
      eventType: original.eventType,
      body: original.body,
      replayOf: original.replayOf ?? original.id,
      replayedBy: change.actor,
    },
    "webhook.replayed",
  );
}

/** Sends a `webhook.test` delivery to the endpoint. */
export async function sendTestDelivery(
  context: WebhookContext,
  endpointId: string,
  change: Change,
) {
  const endpoint = await requireEndpoint(context.runtime.db, change.workspaceId, endpointId);
  const eventId = context.runtime.newId("evt");
  const body = bodyOf({
    id: eventId,
    type: TEST_EVENT_TYPE,
    version: 1,
    occurredAt: context.runtime.now(),
    workspaceId: change.workspaceId,
    subject: subjectOf(endpoint.id),
    payload: { endpointId: endpoint.id },
  });
  return deliverNow(
    context,
    change,
    endpoint,
    { eventId, eventType: TEST_EVENT_TYPE, body },
    "webhook.tested",
  );
}
