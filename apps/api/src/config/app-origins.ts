/**
 * Which app origins may call the API with credentials (AC-F007-4, D-024).
 *
 * In order: the `APP_ORIGINS` variable when a person set one (an override),
 * else the origins an instance admin saved in setup, else a default derived
 * from the API's own address: any https origin on the API's registrable
 * domain (any `http://localhost` port when the API itself runs on localhost).
 * On workers.dev that is every Worker of the account's own subdomain, so a
 * fresh deployment's app reaches its API with no variable set. Saving origins
 * in setup replaces the default with an exact list.
 */
import { isLocalHost, registrableDomain } from "./registrable-domain.ts";

/** Where the allowed app origins came from. */
export type AppOriginSource = "variable" | "settings" | "derived";

export interface AppOriginPolicy {
  source: AppOriginSource;
  /** The exact origins allowed; empty when the default is derived. */
  origins: readonly string[];
  /** For the derived default: the registrable domain whose origins are allowed. */
  site: string | null;
}

/** An http(s) origin with nothing after it; plain http only on a local host. */
export function isWebOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.origin !== value) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && isLocalHost(url.hostname));
}

/** The derived default for an API served from `apiBaseUrl`. */
export function derivedOriginPolicy(apiBaseUrl: string): AppOriginPolicy {
  return { source: "derived", origins: [], site: registrableDomain(new URL(apiBaseUrl).hostname) };
}

/** Whether `origin` may call the API under `policy`. */
export function allowsOrigin(policy: AppOriginPolicy, origin: string): boolean {
  if (policy.origins.includes(origin)) return true;
  if (policy.site === null || !isWebOrigin(origin)) return false;
  const { hostname } = new URL(origin);
  return registrableDomain(hostname) === policy.site;
}
