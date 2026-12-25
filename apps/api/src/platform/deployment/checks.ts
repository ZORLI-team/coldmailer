/**
 * The deployment checks of the platform (T-087), each run on its own from
 * the deployment screen and none changing anything:
 *
 * - `vault`: MASTER_KEY is set, well formed and opens the instance's data key.
 * - `buildbase`: first-run setup's credential test (AC-F009-2) on the saved
 *   details and secrets.
 * - `api_token`: the org API token reads the organisation's workspaces, the
 *   read the provisioning backfill makes (T-078). The memory copy of the
 *   token is forgotten first, so the saved one is what is tested.
 * - `webhook_secret`: the signing secret is saved and a delivery signed with
 *   it passes the webhook's own signature check. It cannot prove BuildBase
 *   holds the same secret; only a real delivery does, so the check also
 *   answers when the last verified delivery was handled (`lastDeliveryAt`,
 *   milliseconds; absent until one is), for the setup wizard's live status
 *   (T-091, CR-114).
 */
import { WEBHOOK_REPLAY_WINDOW_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { MS_PER_SECOND } from "@ce/core/time";
import { BUILDBASE_WEBHOOK_SECRET } from "../setup/secrets.ts";
import { desc, eq, processedEvents } from "@ce/db";
import type { WorkerBindings } from "../../config/index.ts";
import { workerSecretsOf } from "../../config/index.ts";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import { forgetServiceSessions, listOrgWorkspaces } from "../buildbase/index.ts";
import { WEBHOOK_HANDLER } from "../provisioning/index.ts";
import { checkWebhookSignature } from "../buildbase/webhook-signature.ts";
import type { Fetch } from "../../observability/index.ts";
import { type Setup } from "../setup/index.ts";
import { assertVaultReady, checkVaultHealth, createVault } from "../vault/index.ts";
import { DEPLOYMENT_ERRORS } from "./errors.ts";
import type { CheckDetails } from "./result.ts";

/** BuildBase's webhook signing secret in the instance vault (F-012). */
const HEX_RADIX = 16;
const HEX_WIDTH = 2;

export async function checkVault(env: WorkerBindings): Promise<CheckDetails> {
  const { MASTER_KEY } = workerSecretsOf(env);
  const options = { db: createEventRuntime(env).db, env: { MASTER_KEY } };
  // Throws the vault's own error (missing, malformed or wrong MASTER_KEY).
  await assertVaultReady(options);
  const health = await checkVaultHealth(options);
  return { dataKeys: health.status === "ok" ? health.dataKeys : "none" };
}

export async function checkBuildBase(setup: Setup, returnUrl: string): Promise<CheckDetails> {
  await setup.testSavedBuildBase(returnUrl);
  const { state } = await setup.store.read();
  return { serverUrl: state.buildbase?.serverUrl ?? "" };
}

export async function checkApiToken(
  env: WorkerBindings,
  logger: Logger,
  fetchImpl?: Fetch,
): Promise<CheckDetails> {
  forgetServiceSessions();
  const workspaces = await listOrgWorkspaces(env, logger, fetchImpl);
  return { workspaces: workspaces.length };
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(HEX_RADIX).padStart(HEX_WIDTH, "0"))
    .join("");
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

export async function checkWebhookSecret(
  env: WorkerBindings,
  now: () => number,
): Promise<CheckDetails> {
  const runtime = createEventRuntime(env);
  const { MASTER_KEY } = workerSecretsOf(env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now }).forInstance();
  let secret: string;
  try {
    secret = (await vault.get(BUILDBASE_WEBHOOK_SECRET)).reveal();
  } catch (error) {
    if (isNotFound(error)) throw new AppError(DEPLOYMENT_ERRORS.webhookSecretMissing);
    throw error;
  }
  const at = now();
  const timestamp = String(Math.floor(at / MS_PER_SECOND));
  const body = JSON.stringify({ event: "deployment.check", id: `check_${String(at)}` });
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  const result = await checkWebhookSignature({
    body,
    signature: `sha256=${hex(signature)}`,
    timestamp,
    secret,
    now: at,
    maxAgeSeconds: WEBHOOK_REPLAY_WINDOW_SECONDS,
  });
  if (result !== "valid") throw new AppError(DEPLOYMENT_ERRORS.webhookSignatureFailed);
  const masked = (await vault.describe(BUILDBASE_WEBHOOK_SECRET)).masked;
  const lastDeliveryAt = await lastDelivery(runtime.db);
  return lastDeliveryAt === null ? { masked } : { masked, lastDeliveryAt };
}

/** When the newest verified BuildBase delivery was handled (its mark); null before any. */
async function lastDelivery(db: EventRuntime["db"]): Promise<number | null> {
  const [row] = await db.forInstance().select(processedEvents, {
    where: eq(processedEvents.handler, WEBHOOK_HANDLER),
    orderBy: [desc(processedEvents.createdAt)],
    limit: 1,
  });
  return row?.createdAt ?? null;
}
