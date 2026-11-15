/**
 * The registrable domain ("site") of a host, used to check that every app
 * origin shares one with the API, so the API's HttpOnly session cookie
 * reaches it (decision D-012, AC-F007-4).
 *
 * This is not the full Public Suffix List: it knows the multi-label public
 * suffixes the product is deployed under (workers.dev for staging, D-019) and
 * the common country second levels. Any other host's registrable domain is its
 * last two labels. App origins are set by an instance admin, so the check is a
 * guard against configuration mistakes; the CORS allowlist itself is exact.
 */
const MULTI_LABEL_PUBLIC_SUFFIXES: ReadonlySet<string> = new Set([
  "workers.dev",
  "pages.dev",
  "co.uk",
  "org.uk",
  "ac.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "co.jp",
  "com.br",
  "co.in",
  "co.za",
]);

const LOCAL_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export function isLocalHost(host: string): boolean {
  return LOCAL_HOSTS.has(host);
}

/** `app.zorli.workers.dev` gives `zorli.workers.dev`; `api.example.com` gives `example.com`. */
export function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (isLocalHost(host) || IPV4.test(host) || host.startsWith("[")) return host;
  const labels = host.split(".");
  const lastTwo = labels.slice(-2).join(".");
  const keep = MULTI_LABEL_PUBLIC_SUFFIXES.has(lastTwo) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

/** True when both hosts belong to the same registrable domain. */
export function sameSite(hostA: string, hostB: string): boolean {
  return registrableDomain(hostA) === registrableDomain(hostB);
}
