/**
 * `@ce/core/deployment`: how one deployment's parts find each other, shared by
 * the API, the App Worker and the app so each rule is written once (CR-156).
 */

/** BuildBase's API for organisations on its hosted service; setup may name another. */
export const DEFAULT_BUILDBASE_SERVER_URL = "https://api.console.buildbase.app";

/** Hosts of this machine, as `URL.hostname` writes them. */
const LOCAL_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalHost(host: string): boolean {
  return LOCAL_HOSTS.has(host);
}

/** Whether a URL is https, or plain http on this machine (local development). */
export function isSecureUrl(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && isLocalHost(url.hostname));
}

/** The part of a Worker's first host label that says which of the two it is. */
export type WorkerPart = "app" | "api";

/**
 * The origin of the Worker beside this one (D-024): the first label's last
 * `from` part (split on `-`) becomes the other part, so
 * `zorli-app.<you>.workers.dev` and `zorli-api.<you>.workers.dev`,
 * or `app.example.com` and `api.example.com`, find each other. An app on a
 * bare domain (`example.com`) finds `api.example.com` (CR-188); the other way
 * round an API cannot tell a bare app, so APP_ORIGINS names it. Null when the
 * address has no such part, a port, or plain http.
 */
export function siblingOrigin(address: string | undefined, from: WorkerPart): string | null {
  if (address === undefined || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== "https:" || url.port !== "") return null;
  const [first = "", ...rest] = url.hostname.split(".");
  if (rest.length === 1) return from === "app" ? `https://api.${url.hostname}` : null;
  const parts = first.split("-");
  const index = parts.lastIndexOf(from);
  if (index < 0 || rest.length === 0) return null;
  parts[index] = from === "app" ? "api" : "app";
  return `https://${[parts.join("-"), ...rest].join(".")}`;
}
