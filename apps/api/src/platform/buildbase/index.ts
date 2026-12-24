/**
 * The BuildBase facade (docs/ARCHITECTURE.md, Platform facade): the only code
 * that talks to BuildBase. Sign-in and sessions (F-011): the code exchange,
 * the session cache, what a member may do in a workspace, recent sign-ins,
 * the service credential (the org API token) for background work, and the organisation's
 * workspaces read with it (T-078's provisioning backfill), and BuildBase
 * notification events (T-038's `notify`), and the organisation's Collections
 * read with the SDK's server client and cached (T-046), and the agent
 * stack of the MCP endpoint with its token minting (T-063), and credit
 * holds, plans and limit claims for hosted mode (T-064). The HTTP side
 * (cookie, guards, `/v1/auth`) is in `src/http/routes/auth/`.
 */
export {
  createBuildBaseBilling,
  type BuildBaseBilling,
  type CreditHold,
  type CreditsShort,
  type PlanEntitlement,
  type ReserveRequest,
} from "./billing.ts";
export { BUILDBASE_ERRORS } from "./errors.ts";
export {
  collectionsOf,
  COLLECTIONS_CACHE_PREFIX,
  createCollectionsReader,
  type CollectionItem,
  type CollectionsCache,
  type CollectionsReader,
} from "./collections.ts";
export {
  createBuildBaseHttp,
  type BuildBaseCaller,
  type BuildBaseHttp,
  type BuildBaseServer,
} from "./http.ts";
export {
  createBuildBaseNotifier,
  notifierOf,
  type BuildBaseNotifier,
  type NotificationData,
  type NotificationRequest,
  type NotificationResult,
} from "./notify.ts";
export { memberAccess, NO_ACCESS, type MemberAccess } from "./permissions.ts";
export {
  createServiceSessions,
  forgetServiceSessions,
  serviceCallRefused,
  type ServiceSession,
  type ServiceSessions,
} from "./service-session.ts";
export { exchangeServiceToken } from "./service-exchange.ts";
export {
  kvSessionCache,
  SESSION_KEY_PREFIX,
  sessionDigest,
  type SessionCache,
  type SessionUser,
} from "./session-cache.ts";
export { createSessions, type Session, type Sessions } from "./sessions.ts";
export { listOrgWorkspaces, listWorkspaces } from "./workspace-list.ts";
export { buildBaseOf, setBuildBaseClock, type BuildBaseFacade } from "./worker.ts";
export {
  buildBaseWorkspaceIdSchema,
  localWorkspaceId,
  noWorkspacesProvisioned,
  setWorkspaceDirectory,
  WORKSPACE_HEADER,
  type WorkspaceDirectory,
} from "./workspaces.ts";
export {
  AGENT_UNTRUSTED_DATA_NOTE,
  agentStackOf,
  agentText,
  AgentToolError,
  defineAgentResource,
  defineAgentResourceTemplate,
  defineAgentTool,
  mintAgentAccess,
  revokeAgentAccess,
  verifyAgentAccess,
  type AgentRevocation,
  type AgentAuth,
  type AgentDiscoveryCache,
  type AgentStack,
  type AgentStackOptions,
  type AgentTokenAnswer,
  type AgentResource,
  type AgentResourceTemplate,
  type AgentTool,
  type AgentToolAnnotations,
  type AgentToolContext,
  type AgentToolErrorCode,
  type AgentToolResult,
} from "./agents.ts";
