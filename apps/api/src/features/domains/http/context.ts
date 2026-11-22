/**
 * The sending domain operations for one request: the event runtime and
 * vault from the Worker's bindings, the request's logger, the resolver the
 * instance's `dns_resolver` setting names (read on the first lookup), the
 * domains' `fetch`, and who is changing what, in which workspace.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";
import type { Change, DomainsContext } from "../context.ts";
import type { DnsResolver } from "../dns/resolver.ts";
import { domainsFetch } from "../network.ts";
import { instanceResolver } from "../recheck.ts";

let clock: () => number = Date.now;

/** Replaces the domains' clock; answers the previous one. Tests only. */
export function setDomainsClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

/** A resolver that reads which endpoint to ask only when a lookup is made. */
function lazyResolver(load: () => Promise<DnsResolver>): DnsResolver {
  let loaded: Promise<DnsResolver> | null = null;
  return {
    async lookup(name, type) {
      loaded ??= load();
      return (await loaded).lookup(name, type);
    },
  };
}

export function domainsOf(c: Context<AppEnv>): DomainsContext {
  const runtime = createEventRuntime(c.env, { now: () => clock() });
  const { MASTER_KEY } = setupSecretsOf(c.env);
  const logger = c.get("logger");
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger,
    resolver: lazyResolver(() => instanceResolver(runtime, logger, domainsFetch)),
    fetch: domainsFetch,
  });
}

/** The signed-in member acting, in the workspace the request names. */
export async function changeOf(c: Context<AppEnv>): Promise<Change> {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, workspaceId, correlationId: c.get("correlationId") };
}
