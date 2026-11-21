/**
 * The retry job (AC-F048-1), run each minute by the cron registry: the
 * WEBHOOK_RETRIES_PER_SWEEP deliveries due soonest are tried again, each
 * written with its outcome in its own batch. A delivery whose endpoint was
 * turned off fails (`endpoint_disabled`) instead of being posted; a retry
 * left behind by a removed endpoint or delivery is dropped.
 */
import { WEBHOOK_RETRIES_PER_SWEEP } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { asc, eq, lte, webhookEndpoints, webhookRetries, type Row } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { WebhookContext } from "./context.ts";
import { attempt, settle } from "./deliveries.ts";
import { requireDelivery, unitSink } from "./send.ts";
import { setupSecretsOf } from "../../platform/setup/index.ts";
import { createVault } from "../../platform/vault/index.ts";
import { webhookFetch } from "./network.ts";

const SYSTEM = "system";

async function retryOne(
  context: WebhookContext,
  retry: Row<typeof webhookRetries>,
  correlationId: string,
) {
  const { db } = context.runtime;
  const workspaceId = retry.deliveryWorkspaceId as Id<"ws">;
  const instance = db.forInstance();
  const drop = () =>
    instance.delete(webhookRetries, eq(webhookRetries.deliveryId, retry.deliveryId));
  const delivery = await requireDelivery(context, workspaceId, retry.deliveryId).catch(() => null);
  const repository = db.forWorkspace(workspaceId);
  const [endpoint] =
    delivery === null
      ? []
      : await repository.select(webhookEndpoints, {
          where: eq(webhookEndpoints.id, delivery.endpointId),
        });
  if (delivery === null || endpoint === undefined) {
    await db.batch([drop()]);
    return "dropped";
  }
  const disabled = endpoint.status !== "active";
  const outcome = disabled
    ? { ok: false, responseStatus: null, error: "endpoint_disabled" }
    : await attempt(context, workspaceId, endpoint, delivery);
  const uow = repository.unitOfWork();
  const events: EventInput[] = [];
  const sink = unitSink(context, workspaceId, uow, events, { actor: SYSTEM, correlationId });
  const status = settle(
    db,
    workspaceId,
    delivery,
    outcome,
    context.runtime.now(),
    sink,
    disabled ? "endpoint_disabled" : "gave_up",
  );
  await commitAndDispatch(context.runtime, uow, events, context.logger);
  return status;
}

/** Tries the due deliveries again; answers how many were tried. */
export async function retryWebhookDeliveries(context: WebhookContext): Promise<number> {
  const { db, now } = context.runtime;
  const due = await db.forInstance().select(webhookRetries, {
    where: lte(webhookRetries.dueAt, now()),
    orderBy: [asc(webhookRetries.dueAt)],
    limit: WEBHOOK_RETRIES_PER_SWEEP,
  });
  for (const retry of due) {
    const correlationId = context.runtime.newId("cor");
    try {
      const status = await retryOne(context, retry, correlationId);
      context.logger.info("webhook delivery retried", { deliveryId: retry.deliveryId, status });
    } catch (error) {
      const { code, kind } = toAppError(error);
      context.logger.error("webhook retry failed", { deliveryId: retry.deliveryId, code, kind });
    }
  }
  return due.length;
}

/** The cron job: the due deliveries, with the workspace vaults and the deliveries' `fetch`. */
export async function retryWebhooksJob(runtime: EventRuntime, logger: Logger): Promise<number> {
  const { env } = await import("cloudflare:workers");
  const { MASTER_KEY } = setupSecretsOf(env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return retryWebhookDeliveries({ runtime, logger, vault, fetch: webhookFetch });
}
