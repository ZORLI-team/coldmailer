/**
 * The retry job (AC-F048-1), run each minute by the cron registry: the
 * WEBHOOK_RETRIES_PER_SWEEP deliveries due soonest are tried again, each
 * written with its outcome in its own batch. A delivery whose endpoint was
 * turned off fails (`endpoint_disabled`) instead of being posted; a retry
 * left behind by a removed endpoint or delivery is dropped. Each retry is
 * claimed first by moving its due time past the longest a run can take
 * (CR-139), so two overlapping runs never post the same delivery twice.
 * A retry whose delivery cannot be read for another reason (D1 down) is
 * kept for a later run, never dropped (CR-139).
 */
import { WEBHOOK_OUT_TIMEOUT_SECONDS, WEBHOOK_RETRIES_PER_SWEEP } from "@ce/core/constants";
import { isAppError, toAppError } from "@ce/core/errors";
import type { EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_SECOND } from "@ce/core/time";
import { and, asc, eq, lte, webhookEndpoints, webhookRetries, type Row } from "@ce/db";
import { workerEnv, workerSecretsOf } from "../../config/index.ts";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { WebhookContext } from "./context.ts";
import { attempt, settle } from "./deliveries.ts";
import { WEBHOOK_ERRORS } from "./errors.ts";
import { healthAfter } from "./health.ts";
import { requireDelivery, unitSink } from "./send.ts";
import { createVault } from "../../platform/vault/index.ts";
import { webhookFetch } from "./network.ts";

const SYSTEM = "system";
/** The longest one run can take: every retry of a sweep waiting out its timeout. */
const CLAIM_MS = WEBHOOK_RETRIES_PER_SWEEP * WEBHOOK_OUT_TIMEOUT_SECONDS * MS_PER_SECOND;

/** Takes the retry for this run; false when another run took it first. */
async function claim(context: WebhookContext, retry: Row<typeof webhookRetries>) {
  const { db, now } = context.runtime;
  const [rows] = await db.batch([
    db
      .forInstance()
      .update(
        webhookRetries,
        { dueAt: now() + CLAIM_MS },
        and(eq(webhookRetries.deliveryId, retry.deliveryId), eq(webhookRetries.dueAt, retry.dueAt)),
      ),
  ]);
  return rows.length > 0;
}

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
  // Only a delivery that is gone drops its retry; any other failure keeps it (CR-139).
  const delivery = await requireDelivery(context, workspaceId, retry.deliveryId).catch(
    (error: unknown) => {
      if (isAppError(error) && error.code === WEBHOOK_ERRORS.notFound.code) return null;
      throw error;
    },
  );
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
  if (!disabled) {
    const at = { now: context.runtime.now(), correlationId };
    for (const query of healthAfter(db, workspaceId, endpoint, outcome, at)) uow.add(query);
  }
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
      if (!(await claim(context, retry))) continue;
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
  const env = await workerEnv();
  const { MASTER_KEY } = workerSecretsOf(env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return retryWebhookDeliveries({ runtime, logger, vault, fetch: webhookFetch });
}
