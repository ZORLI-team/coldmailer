/**
 * `@ce/adapters/mail/graph`: the Microsoft 365 adapter (F-044). Its manifest
 * and factory are registered in `../../registry.ts`; the API registers
 * Microsoft's OAuth connector and token refresher (`microsoftOAuth`), keeps
 * each mailbox's subscription (`graphSyncPlan`, the adapter's subscription
 * calls) and checks what Graph POSTs to its webhooks
 * (`graphValidationToken`, `parseGraphNotifications`, `clientStateMatches`,
 * `lifecycleRecovery`).
 */
export { createGraphAdapter, type GraphMailboxAdapter } from "./adapter.ts";
export { GRAPH_ERRORS } from "./errors.ts";
export { GRAPH_SCOPES, graphConfigSchema, graphManifest, type GraphConfig } from "./manifest.ts";
export {
  clientStateMatches,
  GRAPH_LIFECYCLE_EVENTS,
  graphValidationToken,
  hashClientState,
  lifecycleRecovery,
  newClientState,
  parseGraphNotifications,
  type GraphLifecycleEvent,
  type GraphNotification,
  type LifecycleRecovery,
} from "./notifications.ts";
export { microsoftOAuth, type MicrosoftOAuth } from "./oauth/microsoft.ts";
export type * from "./oauth/types.ts";
export {
  GRAPH_SUBSCRIPTION_RESOURCE,
  type GraphSubscriptionInfo,
  type SubscriptionRequest,
} from "./subscriptions.ts";
export { graphSyncPlan, type GraphSyncPlan } from "./sync-plan.ts";
