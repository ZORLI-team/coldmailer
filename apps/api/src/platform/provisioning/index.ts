/**
 * Workspace provisioning from BuildBase's webhooks (F-012): the verified
 * receiver, the workspace directory the sign-in guards ask, whether a
 * workspace is still active, and the backfill that provisions workspaces
 * created before the signing secret was saved (T-078). The routes are in
 * `src/http/routes/webhooks/buildbase/` and `src/http/routes/provisioning/`;
 * the permission keys are listed in docs/permissions.md.
 */
export {
  BACKFILL_KEY_PREFIX,
  backfillOnWorker,
  provisionMissingWorkspaces,
  setBackfillClock,
  type BackfillCall,
  type BackfillOptions,
  type BackfillResult,
} from "./backfill/index.ts";
export { applyAction, WEBHOOK_HANDLER, type ChangeOutcome } from "./changes.ts";
export { actionOf, deliverySchema, type Delivery, type DeliveryAction } from "./delivery.ts";
export { activeWorkspaceId, isWorkspaceActive, provisionedWorkspaces } from "./directory.ts";
export { PROVISIONING_ERRORS } from "./errors.ts";
export {
  BUILDBASE_ACTOR,
  directoryEntry,
  storedWorkspace,
  workspaceRecord,
  type StoredWorkspace,
  type WorkspaceRecord,
} from "./records.ts";
export { receiveBuildBaseWebhook, type Receipt, type ReceiverOptions } from "./receiver.ts";
export {
  BUILDBASE_WEBHOOK_SECRET,
  receiveOnWorker,
  saveWebhookSecret,
  setProvisioningClock,
} from "./worker.ts";
