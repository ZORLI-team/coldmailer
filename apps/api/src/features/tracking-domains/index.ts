/**
 * Tracking domains (F-045): a workspace's branded tracking hostnames, each a
 * Cloudflare for SaaS custom hostname on the instance's zone, routed to this
 * Worker. The routes are in `./http/`; the host router in `./router.ts`. For
 * the features that follow:
 *
 * - link and open tracking (T-058) and unsubscribe (T-060) build links on
 *   `trackingHostFor(db, workspaceId)` (null: no active domain, so the
 *   platform host or no tracking), and serve their paths on tracking hosts
 *   with `trackingHostRoutes.define(prefix, handler)`.
 */
export { checkTrackingDomains, checkDueTrackingDomains } from "./recheck.ts";
export { checkSaasConnection } from "./cloudflare/check.ts";
export { saasConnection, type SaasConnection } from "./cloudflare/setup.ts";
export { trackingOf } from "./http/context.ts";
export { TRACKING_DOMAIN_ERRORS } from "./errors.ts";
export { setTrackingClock, trackingDomainRoutes } from "./http/index.ts";
export { setTrackingFetch } from "./network.ts";
export {
  resolveHost,
  routeByHost,
  serveTrackingHost,
  trackingHostRoutes,
  type TrackingHost,
  type TrackingHostHandler,
} from "./router.ts";
export { trackingDomainsSection } from "./settings.ts";
export { trackingHostFor } from "./usable.ts";
