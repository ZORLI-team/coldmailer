/**
 * The guards the route registry runs (T-014 step 3), and who is calling.
 *
 * - `requirePermission`: a live session (AC-F011-2), then the permission.
 *   Keys of the instance (`instance_*`) need an instance admin, kept by
 *   first-run setup (F-009). Every other key is a workspace permission: the
 *   request names its BuildBase workspace in `X-Workspace-Id`, and BuildBase
 *   says what the person may do there (cached for SESSION_CACHE_SECONDS).
 *   A member whose role holds none of our keys is refused with the reason
 *   `no_permission_keys`, so the app can say what an admin must do.
 * - `requireRecentSignIn`: sensitive routes need a sign-in younger than
 *   RECENT_SIGNIN_FOR_SENSITIVE_MINUTES (AC-F011-4).
 * - `sessionCaller`: the shared caller resolver (CR-022, CR-024): the
 *   person's BuildBase id and, when the request names a workspace the person
 *   belongs to, our `ws_` id for it. A caller without one throws on reading
 *   `workspaceId`, so a route that needs a workspace never runs without one.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Context, MiddlewareHandler } from "hono";
import {
  BUILDBASE_ERRORS,
  buildBaseWorkspaceIdSchema,
  localWorkspaceId,
  WORKSPACE_HEADER,
  type MemberAccess,
  type Session,
} from "../../../platform/buildbase/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { provisionMissingWorkspaces } from "../../../platform/provisioning/index.ts";
import type { Permission, PermissionGuard, RecentSignInGuard } from "../../registry.ts";
import type { AppEnv } from "../../types.ts";
import type { Caller, CallerResolver } from "../events/caller.ts";
import { currentSession, facadeFor } from "./current.ts";

const INSTANCE_PERMISSION_PREFIX = "instance_";

/** The `reason` of a refusal to a member whose role holds none of our permission keys. */
export const NO_PERMISSION_KEYS = "no_permission_keys";

export function isInstancePermission(permission: string): boolean {
  return permission.startsWith(INSTANCE_PERMISSION_PREFIX);
}

/** The BuildBase workspace the request names, or null when it names none. */
function requestedWorkspace(c: Context<AppEnv>): string | null {
  const value = c.req.header(WORKSPACE_HEADER);
  if (value === undefined || value.trim() === "") return null;
  const parsed = buildBaseWorkspaceIdSchema.safeParse(value.trim());
  if (!parsed.success)
    throw new AppError(CORE_ERRORS.invalidInput, {
      details: { source: "header", issues: [`${WORKSPACE_HEADER}: invalid_format`] },
    });
  return parsed.data;
}

/** Member access already asked for in a request, by workspace (CR-123, PERF-5). */
const accessByRequest = new WeakMap<Request, Map<string, Promise<MemberAccess>>>();

function memberAccessOf(c: Context<AppEnv>, session: Session, workspace: string) {
  const known = accessByRequest.get(c.req.raw) ?? new Map<string, Promise<MemberAccess>>();
  accessByRequest.set(c.req.raw, known);
  const asked = known.get(workspace);
  if (asked !== undefined) return asked;
  const access = facadeFor(c)
    .sessions()
    .then((sessions) => sessions.access(session, workspace));
  known.set(workspace, access);
  return access;
}

async function isMember(c: Context<AppEnv>, session: Session, workspace: string) {
  const access = await memberAccessOf(c, session, workspace);
  return { access, member: access.isOwner || access.role !== null };
}

export const requirePermission: PermissionGuard = async (c, permission) => {
  const session = await currentSession(c);
  if (isInstancePermission(permission)) {
    if (await facadeFor(c).setup.isInstanceAdmin(session.user.id)) return;
    throw new AppError(CORE_ERRORS.forbidden, { details: { permission } });
  }
  const workspace = requestedWorkspace(c);
  if (workspace === null) throw new AppError(BUILDBASE_ERRORS.workspaceRequired);
  const { access } = await isMember(c, session, workspace);
  // The workspace's creator holds every workspace key, even before the organisation has
  // defined its permission keys in the BuildBase console, so a new owner can start at once.
  if (access.isOwner) return;
  if (access.permissions.includes(permission)) return;
  // Holding none of our keys at all means the organisation has not added them in
  // BuildBase yet (or this role was granted none): the answer says so (CR-123, FLOW-7).
  const details: Record<string, string> = { permission };
  if (access.permissions.length === 0) details["reason"] = NO_PERMISSION_KEYS;
  throw new AppError(CORE_ERRORS.forbidden, { details });
};

/** What the signed-in person may do in the workspace the request names (CR-123, UI-4). */
export async function accessHere(c: Context<AppEnv>) {
  const session = await currentSession(c);
  const workspace = requestedWorkspace(c);
  if (workspace === null) throw new AppError(BUILDBASE_ERRORS.workspaceRequired);
  return (await isMember(c, session, workspace)).access;
}

export const requireRecentSignIn: RecentSignInGuard = async (c) => {
  const session = await currentSession(c);
  if (!(await facadeFor(c).sessions()).isRecent(session))
    throw new AppError(BUILDBASE_ERRORS.recentSignInRequired);
};

/** `requirePermission` as a middleware, for routes outside the registry. */
export function permissionMiddleware(permission: Permission): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await requirePermission(c, permission);
    await next();
  };
}

/** `requireRecentSignIn` as a middleware, for routes outside the registry. */
export function recentSignInMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await requireRecentSignIn(c);
    await next();
  };
}

type WorkspaceOutcome = { id: Id<"ws"> } | { error: AppError };

async function workspaceOf(c: Context<AppEnv>, session: Session): Promise<WorkspaceOutcome> {
  const workspace = requestedWorkspace(c);
  if (workspace === null) return { error: new AppError(BUILDBASE_ERRORS.workspaceRequired) };
  if (!(await isMember(c, session, workspace)).member)
    return { error: new AppError(CORE_ERRORS.forbidden) };
  const id =
    (await localWorkspaceId(c.env, workspace)) ?? (await provisionOnFirstUse(c, workspace));
  return id === null ? { error: new AppError(BUILDBASE_ERRORS.workspaceNotProvisioned) } : { id };
}

/**
 * A workspace BuildBase has just confirmed, with the person's own session, that
 * they belong to, but that no webhook or backfill has provisioned here (CR-109):
 * live BuildBase's org-token session lists only its own user's workspaces, and a
 * workspace made before the webhook secret was saved never sends
 * `workspace.created`. It is provisioned now exactly as the backfill would: one
 * directory entry, workspace record, audit entry and `workspace.provisioned`.
 * An archived workspace stays archived: an id already in the directory is skipped.
 */
async function provisionOnFirstUse(
  c: Context<AppEnv>,
  workspace: string,
): Promise<Id<"ws"> | null> {
  await provisionMissingWorkspaces({
    runtime: createEventRuntime(c.env),
    logger: c.get("logger"),
    correlationId: c.get("correlationId"),
    workspaces: () => Promise.resolve([workspace]),
  });
  return localWorkspaceId(c.env, workspace);
}

export const sessionCaller: CallerResolver = async (c) => {
  const session = await currentSession(c);
  const outcome = await workspaceOf(c, session);
  const caller: Caller = {
    userId: session.user.id,
    get workspaceId(): Id<"ws"> {
      if ("error" in outcome) throw outcome.error;
      return outcome.id;
    },
  };
  return Object.freeze(caller);
};
