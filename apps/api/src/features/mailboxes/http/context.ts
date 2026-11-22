/**
 * The mailbox operations for one request: the event runtime and vault from
 * the Worker's bindings, the coordinators' namespace, KV, the registered
 * connectors and tester, the request's logger, and the redirect URI on this
 * API's own address (D-024: derived from the request unless overridden).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { allowsOrigin } from "../../../config/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import type { CoordinatorBindings } from "../../../objects/mailbox-coordinator/client.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";
import { redirectUriOf } from "../../provider-apps/index.ts";
import type { MailboxesContext } from "../context.ts";
import { MAILBOX_ERRORS } from "../errors.ts";
import type { Actor } from "../model.ts";
import { oauthConnectors } from "../oauth/connector.ts";
import { mailServerTesters } from "../smtp/tester.ts";

let clock: () => number = Date.now;

/** Replaces the mailboxes' clock; answers the previous one. Tests only. */
export function setMailboxesClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

/** The coordinators' binding, read where the Worker runs (not where the OpenAPI file is written). */
async function coordinatorBindings(): Promise<CoordinatorBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

export async function mailboxesOf(c: Context<AppEnv>): Promise<MailboxesContext> {
  const runtime = createEventRuntime(c.env, { now: () => clock() });
  const { MASTER_KEY } = setupSecretsOf(c.env);
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger: c.get("logger"),
    coordinators: (await coordinatorBindings()).MAILBOX_COORDINATOR,
    kv: c.env.CACHE,
    connectors: oauthConnectors,
    testers: mailServerTesters,
    redirectUri: redirectUriOf(c),
  });
}

/** The signed-in member acting, in the workspace the request names. */
export async function actorOf(c: Context<AppEnv>): Promise<Actor> {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { workspaceId, userId, correlationId: c.get("correlationId") };
}

/** The app origin that called, when the API allows it: where the OAuth callback returns. */
export function appOriginOf(c: Context<AppEnv>): string {
  const origin = c.req.header("Origin");
  const result = c.get("runtimeConfig");
  const policy = result.ok ? result.config.appOriginPolicy : result.appOriginPolicy;
  if (origin === undefined || policy === undefined || !allowsOrigin(policy, origin))
    throw new AppError(MAILBOX_ERRORS.originNotAllowed);
  return origin;
}

/** Where the person lands in the app after the callback. */
export function returnUrl(returnTo: string, outcome: Record<string, string>): string {
  const url = new URL("/mailboxes/connect", returnTo);
  for (const [key, value] of Object.entries(outcome)) url.searchParams.set(key, value);
  return url.toString();
}
