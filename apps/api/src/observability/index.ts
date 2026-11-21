/**
 * Observability (F-006): handler metrics in Analytics Engine, the alert check
 * for dead letters and queue lag, and correlation ids on outgoing calls. The
 * event explorer API is in `src/http/routes/events/`.
 */
export { ALERT_CHECK_INTERVAL_MS, checkAlerts, type AlertPayload } from "./alerts.ts";
export {
  analyticsMetrics,
  handlerRunDataPoint,
  INSTANCE_SCOPE,
  type HandlerMetrics,
  type HandlerRunOutcome,
  type HandlerRunPoint,
} from "./metrics.ts";
export { correlatedFetch, type Fetch } from "./outgoing.ts";
