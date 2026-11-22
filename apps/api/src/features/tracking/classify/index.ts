/**
 * Machine-versus-person classification (F-047): each open and click is
 * labelled Machine, Likely a person or A person from the versioned signals
 * file (`@ce/core/tracking-signals`), its timing and its request, and a
 * reply upgrades the answered message's earlier opens to A person. For the
 * rest of the Worker:
 *
 * - the handler registry runs `trackingClassifier` on
 *   `tracking.open_recorded` and `tracking.click_recorded`, and
 *   `replyUpgrader` on `triage.completed`;
 * - `/v1/tracking` serves `messageActivityRoute`, people only by default;
 * - automations subscribe to `tracking.classified` and act on the label
 *   `person` only (`triggersAutomations`).
 */
export { messageActivity, type MessageActivity } from "./activity.ts";
export { CLASSIFY_ERRORS } from "./errors.ts";
export { CLASSIFY_HANDLERS, replyUpgrader, trackingClassifier } from "./handlers.ts";
export { messageActivityRoute } from "./http/routes.ts";
export { classifyHit, type TrackingHit, type Verdict } from "./rules.ts";
