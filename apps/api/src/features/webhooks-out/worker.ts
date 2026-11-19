/**
 * The webhook context on the running Worker (and in tests, from their own
 * bindings): the event runtime and vault from the bindings, the feature's
 * clock and `fetch`.
 */
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../../config/index.ts";
import { createEventRuntime, type EventRuntimeOverrides } from "../../events/runtime.ts";
import { setupSecretsOf } from "../../platform/setup/index.ts";
import { createVault } from "../../platform/vault/index.ts";
import type { WebhookContext } from "./context.ts";
import { webhookFetch, webhookNow } from "./network.ts";

export type WebhookContextSource = (logger: Logger) => Promise<WebhookContext>;

export function webhookContextFor(
  env: WorkerBindings,
  logger: Logger,
  overrides: EventRuntimeOverrides = {},
): WebhookContext {
  const runtime = createEventRuntime(env, { now: webhookNow, ...overrides });
  const { MASTER_KEY } = setupSecretsOf(env);
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger,
    fetch: webhookFetch,
  });
}

export const workerWebhookContext: WebhookContextSource = async (logger) => {
  const { env } = await import("cloudflare:workers");
  return webhookContextFor(env, logger);
};
