/**
 * Link and open tracking (F-046): off by default, opted into per workspace
 * (the `tracking` section), campaign, step and link, through the
 * workspace's active tracking domain (F-045). For the rest of the Worker:
 *
 * - the send interface passes every claimed message through
 *   `trackOutgoing` (the rewrite step) before the adapter sends it;
 * - the host router serves `CLICK_PATH` and `OPEN_PATH` with `serveClick`
 *   and `serveOpen` (`trackingHostRoutes.define`);
 * - the `tracking_retention` Cron job deletes opens and clicks past their
 *   retention (`purgeExpiredTracking`);
 * - machine-versus-person labels (F-047) read `tracking_events` and react to
 *   `tracking.open_recorded` and `tracking.click_recorded`.
 */
export { TRACKING_ERRORS } from "./errors.ts";
export { serveClick, serveOpen, setTrackingHostClock } from "./host.ts";
export { trackingRoutes } from "./http/index.ts";
export { truncateIp } from "./ip.ts";
export { trackOutgoing, type OutgoingEmail, type TrackingDeps } from "./outgoing.ts";
export { CLICK_PATH, OPEN_PATH } from "./paths.ts";
export { purgeExpiredTracking } from "./retention.ts";
export { retentionRescheduler } from "./retention-change.ts";
export { trackingSection } from "./settings.ts";
