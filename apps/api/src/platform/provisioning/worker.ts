/**
 * Provisioning on the running Worker: the receiver built from its bindings,
 * with the webhook signing secret read from the instance vault
 * (`buildbase.webhook_secret`, saved by an instance admin through
 * `PUT /v1/webhooks/buildbase/secret`), and that save.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { BUILDBASE_WEBHOOK_SECRET } from "../setup/secrets.ts";
import type { WorkerBindings } from "../../config/index.ts";
import { workerSecretsOf } from "../../config/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { createVault, type SecretMetadata } from "../vault/index.ts";
import { receiveBuildBaseWebhook, type Receipt, type WebhookRequest } from "./receiver.ts";

export { BUILDBASE_WEBHOOK_SECRET };

let clock: () => number = Date.now;

/** Replaces provisioning's clock; answers the previous one. Tests only. */
export function setProvisioningClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

function instanceVaultOf(env: WorkerBindings) {
  const runtime = createEventRuntime(env, { now: () => clock() });
  const { MASTER_KEY } = workerSecretsOf(env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return { runtime, vault: vault.forInstance() };
}

function isNotFound(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.notFound.code;
}

export interface WebhookCall extends WebhookRequest {
  logger: Logger;
  correlationId: Id<"cor">;
}

export function receiveOnWorker(env: WorkerBindings, call: WebhookCall): Promise<Receipt> {
  const { runtime, vault } = instanceVaultOf(env);
  return receiveBuildBaseWebhook(
    {
      runtime,
      logger: call.logger,
      correlationId: call.correlationId,
      secret: async () => {
        try {
          return (await vault.get(BUILDBASE_WEBHOOK_SECRET)).reveal();
        } catch (error) {
          if (isNotFound(error)) return null;
          throw error;
        }
      },
    },
    call,
  );
}

/** Saves (or replaces) the signing secret; answers its masked metadata, never the value. */
export async function saveWebhookSecret(
  env: WorkerBindings,
  secret: string,
  change: { actor: string; correlationId: string },
): Promise<SecretMetadata> {
  const { vault } = instanceVaultOf(env);
  const existing = await vault.list();
  return existing.some((entry) => entry.name === BUILDBASE_WEBHOOK_SECRET)
    ? vault.replace(BUILDBASE_WEBHOOK_SECRET, secret, change)
    : vault.put(BUILDBASE_WEBHOOK_SECRET, secret, change);
}
