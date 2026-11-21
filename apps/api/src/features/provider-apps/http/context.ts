/**
 * The provider app operations for one request: the event runtime and vault
 * from the Worker's bindings, the request's logger, the redirect URI on this
 * API's own address (D-024: derived from the request unless overridden), and
 * who is changing what.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";
import type { Change, ProviderAppsContext } from "../context.ts";
import { dayToTime } from "../model.ts";
import { PROVIDER_APP_ERRORS } from "../errors.ts";
import { providerAppMailboxes } from "../usage.ts";

/**
 * Where Google and Microsoft send people back after they sign in to connect
 * a mailbox. The mailbox connection feature (T-023) answers this path.
 */
export const PROVIDER_APP_REDIRECT_PATH = "/v1/mailboxes/oauth/callback";

let clock: () => number = Date.now;

/** Replaces the provider apps' clock; answers the previous one. Tests only. */
export function setProviderAppsClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

/** This API's address: the runtime config's, else the request's own origin. */
function apiBaseOf(c: Context<AppEnv>): string {
  const config = c.get("runtimeConfig");
  return config.ok ? config.config.apiBaseUrl : new URL(c.req.url).origin;
}

export function redirectUriOf(c: Context<AppEnv>): string {
  return `${apiBaseOf(c)}${PROVIDER_APP_REDIRECT_PATH}`;
}

export function providerAppsOf(c: Context<AppEnv>): ProviderAppsContext {
  const runtime = createEventRuntime(c.env, { now: () => clock() });
  const { MASTER_KEY } = setupSecretsOf(c.env);
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger: c.get("logger"),
    redirectUri: redirectUriOf(c),
    mailboxes: providerAppMailboxes,
  });
}

/** The signed-in person making a change, and the request's correlation id. */
export async function changeOf(c: Context<AppEnv>): Promise<Change> {
  const { userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, correlationId: c.get("correlationId") };
}

/** `YYYY-MM-DD` as a time; null stays null; a day that does not exist is refused. */
export function expiryOf(day: string | null): number | null {
  if (day === null) return null;
  const time = dayToTime(day);
  if (time === null)
    throw new AppError(PROVIDER_APP_ERRORS.invalidFields, {
      details: { issues: ["secretExpiresOn: a real day, YYYY-MM-DD"] },
    });
  return time;
}
