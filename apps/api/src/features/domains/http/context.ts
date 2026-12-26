/**
 * The sending domain operations for one request: the event runtime and
 * vault from the Worker's bindings, the request's logger, the resolver the
 * instance's `dns_resolver` setting names (read on the first lookup), the
 * domains' `fetch`, and who is changing what, in which workspace.
 */
import type { Context } from "hono";
import { workerSecretsOf } from "../../../config/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { createVault } from "../../../platform/vault/index.ts";
import type { DomainsContext } from "../context.ts";
import type { DnsResolver } from "../dns/resolver.ts";
import { domainsFetch } from "../network.ts";
import { instanceResolver } from "../recheck.ts";
import { replaceableClock } from "../../../platform/replaceable.ts";

const clock = replaceableClock();

/** Replaces the domains' clock; answers the previous one. Tests only. */
export const setDomainsClock = clock.replace;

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
  const runtime = createEventRuntime(c.env, { now: clock.now });
  const { MASTER_KEY } = workerSecretsOf(c.env);
  const logger = c.get("logger");
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger,
    resolver: lazyResolver(() => instanceResolver(runtime, logger, domainsFetch)),
    fetch: domainsFetch,
  });
}

export { changeOf } from "../../../http/routes/events/caller.ts";
