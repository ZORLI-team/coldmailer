/**
 * The BuildBase webhook receiver (F-012). Nothing is parsed or written before
 * the signature is checked (CL-SEC-03):
 *
 * 1. the signing secret from the instance vault (503 without one);
 * 2. the signature over the raw body, and a timestamp within
 *    WEBHOOK_REPLAY_WINDOW_SECONDS of now (AC-F012-4): an unsigned, forged or
 *    stale delivery is refused with 401 and logged, and changes nothing;
 * 3. the body, parsed with zod;
 * 4. a delivery handled before (same id, as BuildBase retries and as a
 *    replay within the window would be) is acknowledged as a duplicate,
 *    logged, and changes nothing;
 * 5. its action, committed with the delivery's mark.
 */
import { WEBHOOK_REPLAY_WINDOW_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  checkWebhookSignature,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  type WebhookSignatureCheck,
} from "../buildbase/webhook-signature.ts";
import {
  alreadyDelivered,
  applyAction,
  type ChangeContext,
  type ChangeOutcome,
} from "./changes.ts";
import { actionOf, deliverySchema } from "./delivery.ts";
import { PROVISIONING_ERRORS } from "./errors.ts";

export interface ReceiverOptions {
  runtime: EventRuntime;
  logger: Logger;
  correlationId: Id<"cor">;
  /** The signing secret BuildBase shows for our endpoint; null when none is saved. */
  secret: () => Promise<string | null>;
}

export interface WebhookRequest {
  /** The raw body, exactly as received. */
  body: string;
  headers: Headers;
}

export interface Receipt {
  received: true;
  outcome: ChangeOutcome;
}

const REFUSALS = {
  unsigned: PROVISIONING_ERRORS.unsigned,
  invalid: PROVISIONING_ERRORS.signatureInvalid,
  expired: PROVISIONING_ERRORS.expired,
} as const satisfies Record<Exclude<WebhookSignatureCheck, "valid">, unknown>;

function refuse(logger: Logger, error: AppError): never {
  // The code only: never the body, the signature or the secret.
  logger.warn("buildbase webhook refused", { code: error.code });
  throw error;
}

function parseBody(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

export async function receiveBuildBaseWebhook(
  options: ReceiverOptions,
  request: WebhookRequest,
): Promise<Receipt> {
  const { runtime, logger } = options;
  const secret = await options.secret();
  if (secret === null) refuse(logger, new AppError(PROVISIONING_ERRORS.notConfigured));
  const signature = request.headers.get(SIGNATURE_HEADER);
  const check = await checkWebhookSignature({
    body: request.body,
    signature,
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    secret,
    now: runtime.now(),
    maxAgeSeconds: WEBHOOK_REPLAY_WINDOW_SECONDS,
  });
  if (check !== "valid") refuse(logger, new AppError(REFUSALS[check]));

  const parsed = deliverySchema.safeParse(parseBody(request.body));
  if (!parsed.success) refuse(logger, new AppError(PROVISIONING_ERRORS.invalidPayload));
  const delivery = parsed.data;
  const context: ChangeContext = {
    runtime,
    logger,
    correlationId: options.correlationId,
    deliveryKey: delivery.id ?? `signature:${signature ?? ""}`,
  };
  if (await alreadyDelivered(context)) {
    logger.info("buildbase webhook already handled", { event: delivery.event });
    return { received: true, outcome: "duplicate" };
  }
  const action = actionOf(delivery);
  if (action === null)
    refuse(
      logger,
      new AppError(PROVISIONING_ERRORS.invalidPayload, { details: { event: delivery.event } }),
    );
  const outcome = await applyAction(context, action);
  logger.info("buildbase webhook handled", { event: delivery.event, outcome });
  return { received: true, outcome };
}
