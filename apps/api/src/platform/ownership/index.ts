/**
 * Ownership and sharing (F-013): the ownership table (`resource_scopes`),
 * the visibility resolver, sharing, member-leave transfers and private
 * mailbox content. Features that create owned resources add their row with
 * `claimResource` in the same batch; features that use resources add a
 * usage check to `resourceUsage`; features that return mailbox content ask
 * `authorizeContentRead` first. The routes are in `./http/`.
 */
export { DEPARTURES_HANDLER, memberDepartures } from "./departures.ts";
export { OWNERSHIP_ERRORS } from "./errors.ts";
export {
  authorizeContentRead,
  privateMailboxesSection,
  type ContentRead,
} from "./private-mailboxes.ts";
export {
  assertScopeAllowed,
  RESOURCE_TYPE_KEYS,
  RESOURCE_TYPES,
  resourceTypeOf,
  type ResourceType,
  type ResourceTypeKey,
} from "./resource-types.ts";
export { changeScope, type ScopeChange, type ShareScope } from "./sharing.ts";
export {
  awaitingTransfer,
  claimResource,
  findResource,
  lookUpResource,
  RESOURCES,
  visibleResources,
  type Claim,
  type ResourcePage,
  type ResourceRow,
} from "./store.ts";
export { departureOf, handOver, transferQueries, type TransferRequest } from "./transfers.ts";
export {
  createUsageChecks,
  resourceUsage,
  type ResourceRef,
  type UsageCheck,
  type UsageChecks,
} from "./usage.ts";
export {
  accessTo,
  visibleTo,
  type Access,
  type ScopedResource,
  type Viewer,
  type VisibleResource,
} from "./visibility.ts";
