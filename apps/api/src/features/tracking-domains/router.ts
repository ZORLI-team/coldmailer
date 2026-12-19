/**
 * The host router (AC-F045-2): every request the Worker receives passes
 * here first (`src/index.ts`). A request on one of the instance's own hosts
 * goes to the API: this machine, workers.dev, the API_BASE_URL host, and
 * the Cloudflare for SaaS zone with its subdomains. Any other host reached
 * the Worker as a custom hostname: when it is a tracking domain it is served
 * as one, otherwise it is refused (421). Before Cloudflare for SaaS is set
 * up (or once it is disconnected) every other host goes to the API, as
 * before, except a known tracking hostname, which keeps serving the links in
 * mail already sent (CR-139).
 *
 * On a tracking host, `/robots.txt` disallows all crawling, `/` redirects to
 * the domain's company website, and the paths features add (open and click
 * tracking, T-058; unsubscribe, T-060) are served through
 * `trackingHostRoutes.define(prefix, handler)`. Anything else is 404.
 *
 * A removed domain's hostname, kept for TRACKING_DOMAIN_REMOVED_KEEP_DAYS
 * (T-085), serves only unsubscribe links, for its workspace's tokens (the
 * handler checks them); everything else on it is 404.
 */
import { toAppError } from "@ce/core/errors";
import { newId, parseId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import type { WorkerEnv } from "../../config/env.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { kvSettingsCache } from "../../platform/settings/index.ts";
import { withinZone } from "./model.ts";
import { servedAfterRemoval } from "./removed/index.ts";
import { trackingSettings, zoneOf } from "./settings.ts";
import { findHostname } from "./store.ts";

export interface TrackingHost {
  hostname: string;
  domainId: string;
  workspaceId: Id<"ws">;
  websiteUrl: string;
  /** Set when the domain was removed and its hostname is kept for unsubscribe links (T-085). */
  removed?: true;
}

export type TrackingHostHandler = (
  request: Request,
  host: TrackingHost,
  env: WorkerEnv,
) => Response | Promise<Response>;

export const ROBOTS_TXT = "User-agent: *\nDisallow: /\n";

const HTTP_FOUND = 302;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_MISDIRECTED = 421;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const READS = new Set(["GET", "HEAD"]);
const NOINDEX = "noindex, nofollow";

const handlers = new Map<string, TrackingHostHandler>();

/** The paths tracking hosts serve beyond `/` and `/robots.txt`, by prefix (such as `/u/`). */
export const trackingHostRoutes = Object.freeze({
  /** Serves `prefix` on every tracking host; answers what removes it. */
  define(prefix: string, handler: TrackingHostHandler): () => void {
    handlers.set(prefix, handler);
    return () => {
      if (handlers.get(prefix) === handler) handlers.delete(prefix);
    };
  },
  find(path: string): TrackingHostHandler | null {
    for (const [prefix, handler] of handlers) if (path.startsWith(prefix)) return handler;
    return null;
  },
});

function text(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": NOINDEX, ...headers },
  });
}

/** This machine, workers.dev, and the API_BASE_URL host are always the API's. */
function ownHost(host: string, env: Pick<WorkerEnv, "API_BASE_URL">): boolean {
  if (LOCAL_HOSTS.has(host) || host.endsWith(".workers.dev")) return true;
  try {
    return env.API_BASE_URL !== undefined && new URL(env.API_BASE_URL).hostname === host;
  } catch {
    // An unreadable API_BASE_URL names no host; /config.json reports it.
    return false;
  }
}

/** What a host is: the API's, a tracking domain, or unknown (refused). */
export async function resolveHost(
  env: WorkerEnv,
  host: string,
): Promise<"api" | "unknown" | TrackingHost> {
  if (ownHost(host, env)) return "api";
  const logger = createLogger({ correlationId: newId("cor"), fields: { job: "host_router" } });
  try {
    const runtime = createEventRuntime(env);
    const cache = kvSettingsCache(env.CACHE, runtime.now);
    const zone = zoneOf(await trackingSettings(runtime, logger, cache).setup());
    if (zone !== null && (withinZone(host, zone.zoneName) || host === zone.cnameTarget))
      return "api";
    const found = await findHostname(runtime.db, host);
    // Without a zone (before setup, or after it was disconnected) an unknown host still reaches
    // the API, but a known tracking hostname keeps serving its links (CR-139).
    if (found === null) return zone === null ? "api" : "unknown";
    return {
      hostname: found.hostname,
      domainId: found.domainId,
      workspaceId: parseId(found.domainWorkspaceId, "ws"),
      websiteUrl: found.websiteUrl,
      ...(found.removedAt === null ? {} : { removed: true as const }),
    };
  } catch (error) {
    // Before setup or without the bindings, the API answers (and explains) as it always has.
    const { code, kind } = toAppError(error);
    logger.warn("host routing skipped", { code, kind });
    return "api";
  }
}

/** A tracking host's answer to `request`. */
export async function serveTrackingHost(
  request: Request,
  host: TrackingHost,
  env: WorkerEnv,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (host.removed === true && !servedAfterRemoval(pathname))
    return text("Not found\n", HTTP_NOT_FOUND);
  const handler = trackingHostRoutes.find(pathname);
  if (handler !== null) return handler(request, host, env);
  if (pathname !== "/" && pathname !== "/robots.txt") return text("Not found\n", HTTP_NOT_FOUND);
  if (!READS.has(request.method))
    return text("Method not allowed\n", HTTP_METHOD_NOT_ALLOWED, { allow: "GET, HEAD" });
  if (pathname === "/robots.txt") return text(ROBOTS_TXT, 200);
  return new Response(null, {
    status: HTTP_FOUND,
    headers: { location: host.websiteUrl, "x-robots-tag": NOINDEX, "cache-control": "no-store" },
  });
}

/** The Worker's `fetch`: tracking hosts here, unknown hosts refused, everything else to `api`. */
export async function routeByHost(
  request: Request,
  env: WorkerEnv,
  api: () => Response | Promise<Response>,
): Promise<Response> {
  const host = new URL(request.url).hostname.toLowerCase();
  const resolved = await resolveHost(env, host);
  if (resolved === "api") return api();
  if (resolved === "unknown")
    return text("This host is not served here.\n", HTTP_MISDIRECTED, {
      "cache-control": "no-store",
    });
  return serveTrackingHost(request, resolved, env);
}
