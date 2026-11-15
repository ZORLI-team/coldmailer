/**
 * The BuildBase facade (docs/ARCHITECTURE.md, Platform facade): the only code
 * that talks to BuildBase. Sign-in and sessions (F-011): the code exchange,
 * the session cache, what a member may do in a workspace, recent sign-ins
 * and the service session for background work. The HTTP side (cookie,
 * guards, `/v1/auth`) is in `src/http/routes/auth/`.
 */
export { BUILDBASE_ERRORS } from "./errors.ts";
export {
  createBuildBaseHttp,
  type BuildBaseHttp,
  type BuildBaseServer,
  type ServiceSessionGrant,
} from "./http.ts";
export { NO_ACCESS, resolveAccess, type MemberAccess } from "./permissions.ts";
export {
  createServiceSessions,
  forgetServiceSessions,
  type ServiceSession,
  type ServiceSessions,
} from "./service-session.ts";
export {
  kvSessionCache,
  SESSION_KEY_PREFIX,
  sessionDigest,
  type SessionCache,
  type SessionUser,
} from "./session-cache.ts";
export { createSessions, type Session, type Sessions } from "./sessions.ts";
export { buildBaseOf, setBuildBaseClock, type BuildBaseFacade } from "./worker.ts";
export {
  buildBaseWorkspaceIdSchema,
  localWorkspaceId,
  noWorkspacesProvisioned,
  setWorkspaceDirectory,
  WORKSPACE_HEADER,
  type WorkspaceDirectory,
} from "./workspaces.ts";
