/**
 * `@ce/core/tracking-signals` (F-047): the versioned signals file of relay
 * networks, image proxies, vendor networks and scanner user agents, the
 * labels an open or click can get, and the `tracking.classified` event.
 */
export { TRACKING_SIGNAL_EVENTS } from "./events.ts";
export {
  PEOPLE_LABELS,
  TRACKING_LABEL_REASONS,
  TRACKING_LABELS,
  triggersAutomations,
} from "./labels.ts";
export type { TrackingLabel, TrackingLabelReason } from "./labels.ts";
export { TRACKING_SIGNALS, trackingSignalsFrom } from "./signals.ts";
export type {
  MatchedSignals,
  SignalRequest,
  TrackingSignals,
  TrackingSignalsFile,
} from "./signals.ts";
