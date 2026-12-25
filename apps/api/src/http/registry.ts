/**
 * The HTTP route registry (AC-F007-1, CL-SEC-01). Every route is defined with
 * `defineRoute`, naming a permission key or `public`, and mounted with
 * `register(api, prefix, routes)` from `src/http/routes/index.ts`. `register`
 * refuses a route without a valid permission, and a route registered twice,
 * so the Worker fails at start-up instead of serving an unguarded route.
 *
 * Every non-public route runs the permission guard before its handler, and a
 * sensitive route (`recentSignIn: true`, CL-SEC-01) also runs the recent
 * sign-in guard. Both refuse every request (`auth.signed_out`) until the
 * BuildBase facade installs its guards from `src/http/routes/index.ts`
 * (T-014): a protected route is never open by default.
 *
 * The OpenAPI document names how a protected route may be called (T-061):
 * with the session cookie, or with a workspace API key as the Bearer token
 * (`securitySchemes`, and `security` on every non-public operation).
 */
import { OpenAPIHono, z, type RouteConfig, type RouteHandler } from "@hono/zod-openapi";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { describeIssues } from "@ce/core/validation";
import type { Context, MiddlewareHandler } from "hono";
import { HTTP_ERRORS } from "./errors.ts";
import type { ItemFields } from "./lists/fields.ts";
import { onlyChosenFields } from "./lists/short.ts";
import type { Api, AppEnv } from "./types.ts";

/** A permission key: dotted snake_case such as `mailboxes.connect` (listed in docs/permissions.md by T-015). */
export const PERMISSION_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
export const PUBLIC = "public";

export type Permission = typeof PUBLIC | `${string}.${string}`;

export function isPermission(value: unknown): value is Permission {
  return value === PUBLIC || (typeof value === "string" && PERMISSION_KEY_PATTERN.test(value));
}

/** Decides whether the caller holds `permission`; throws an AppError when not. */
export type PermissionGuard = (c: Context<AppEnv>, permission: Permission) => Promise<void>;

/** The guard until T-014: nobody is signed in yet. */
export const refuseUnauthenticated: PermissionGuard = () =>
  Promise.reject(new AppError(CORE_ERRORS.signedOut));

let permissionGuard: PermissionGuard = refuseUnauthenticated;

/** Replaces the permission guard. Used by tests and by the BuildBase facade (T-014). */
export function setPermissionGuard(guard: PermissionGuard): PermissionGuard {
  const previous = permissionGuard;
  permissionGuard = guard;
  return previous;
}

/** Decides whether the caller signed in recently enough for a sensitive route (AC-F011-4). */
export type RecentSignInGuard = (c: Context<AppEnv>) => Promise<void>;

/** The recent sign-in guard until T-014: nobody is signed in yet. */
export const refuseRecentSignIn: RecentSignInGuard = () =>
  Promise.reject(new AppError(CORE_ERRORS.signedOut));

let recentSignInGuard: RecentSignInGuard = refuseRecentSignIn;

/** Replaces the recent sign-in guard. Used by tests and by the BuildBase facade (T-014). */
export function setRecentSignInGuard(guard: RecentSignInGuard): RecentSignInGuard {
  const previous = recentSignInGuard;
  recentSignInGuard = guard;
  return previous;
}

/**
 * Whether the caller holds `permission`, asked of the installed guard, so an
 * API key answers from its own permissions as a session does from BuildBase
 * (CR-123, API-1). Any refusal other than `forbidden` (signed out) is thrown.
 */
export async function holdsPermission(
  c: Context<AppEnv>,
  permission: Permission,
): Promise<boolean> {
  try {
    await permissionGuard(c, permission);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === CORE_ERRORS.forbidden.code) return false;
    throw error;
  }
}

/**
 * Runs the recent sign-in guard from inside a handler, for a change that is
 * sensitive only in part (a webhook endpoint's address, CR-123 SEC-3).
 */
export function requireRecentSignInFor(c: Context<AppEnv>): Promise<void> {
  return recentSignInGuard(c);
}

/** Makes the `Idempotency-Key` middleware of a create route (CR-123, API-3), with its OpenAPI parameter. */
export interface IdempotencySupport {
  middleware(): MiddlewareHandler<AppEnv>;
  readonly parameter: Record<string, unknown>;
}

let idempotency: IdempotencySupport | null = null;

/** Installs `Idempotency-Key` support, from `src/http/routes/index.ts`. */
export function setIdempotency(support: IdempotencySupport): void {
  idempotency = support;
}

function guardFor(permission: Permission, recentSignIn: boolean): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (permission !== PUBLIC) await permissionGuard(c, permission);
    if (recentSignIn) await recentSignInGuard(c);
    await next();
  };
}

export interface RouteDefinition<R extends RouteConfig> {
  route: R;
  permission: Permission;
  /** A sensitive route (connect mailbox, export, sending rules): needs a recent sign-in. */
  recentSignIn?: boolean;
  /** A create route that honours `Idempotency-Key` (CR-123, API-3). */
  idempotent?: boolean;
  /** A short list whose caller may choose the fields of its items with `fields` (CR-211). */
  chooses?: ItemFields;
  handler: RouteHandler<R, AppEnv>;
}

/** A route ready to register: its OpenAPI config and permission, with the typed handler kept inside. */
export interface ApiRoute {
  readonly method: string;
  readonly path: string;
  readonly permission: unknown;
  /** True for a sensitive route, which also needs a recent sign-in. */
  readonly recentSignIn?: boolean;
  /** The route's OpenAPI config with its zod request schemas, read by the MCP route tools (CR-122). */
  readonly config?: RouteConfig;
  mount(app: Api): void;
}

/** A mounted route with its full path (prefix included), as the MCP route tools see it (CR-122). */
export interface RegisteredRoute {
  readonly method: string;
  /** The full OpenAPI path, such as `/v1/offers/{id}`. */
  readonly path: string;
  readonly permission: Permission;
  readonly config: RouteConfig | null;
  /** True for a sensitive route, which needs a recent sign-in only a person gives (CR-125). */
  readonly recentSignIn: boolean;
}

/** The route with the `fields` field in its query. */
function withFields<R extends RouteConfig>(route: R, { query }: ItemFields): R {
  const given = route.request?.query;
  const own = given instanceof z.ZodObject ? given.shape : {};
  return { ...route, request: { ...route.request, query: z.object({ ...own, ...query }) } };
}

export function defineRoute<R extends RouteConfig>(definition: RouteDefinition<R>): ApiRoute {
  const { permission, handler, chooses } = definition;
  const route = chooses === undefined ? definition.route : withFields(definition.route, chooses);
  const recentSignIn = definition.recentSignIn === true;
  return {
    method: route.method,
    path: route.path,
    permission,
    recentSignIn,
    config: route,
    mount: (app) => {
      const keyed = definition.idempotent === true ? idempotency : null;
      const guarded = {
        ...route,
        middleware: [
          guardFor(permission, recentSignIn),
          ...(keyed === null ? [] : [keyed.middleware()]),
          ...(chooses === undefined ? [] : [onlyChosenFields(chooses)]),
        ],
        ...(keyed === null ? {} : { parameters: [...(route.parameters ?? []), keyed.parameter] }),
        "x-permission": permission,
        ...(permission === PUBLIC ? {} : { security: ROUTE_SECURITY }),
        ...(recentSignIn ? { "x-recent-sign-in": true } : {}),
      };
      app.openapi(guarded, handler);
    },
  };
}

/** Validation failures in request params, query or body become `validation.invalid_input`. */
export function newApi(): Api {
  return new OpenAPIHono<AppEnv>({
    defaultHook: (result) => {
      if (!result.success)
        throw new AppError(CORE_ERRORS.invalidInput, {
          details: { source: result.target, issues: describeIssues(result.error) },
        });
    },
  });
}

/** Either way of calling a protected route: the session cookie, or an API key (T-061). */
const ROUTE_SECURITY = [{ session: [] }, { apiKey: [] }];
const SECURITY_SCHEMES = {
  session: {
    type: "apiKey",
    in: "cookie",
    name: "__Host-ce_session",
    description: "The signed-in person's session, with `X-Workspace-Id` naming the workspace.",
  },
  apiKey: {
    type: "http",
    scheme: "bearer",
    description:
      "A workspace API key (`cmk.…`, Settings: developers): it acts in its own workspace with its role's permissions; routes that need a recent sign-in refuse it.",
  },
} as const;

const registered = new WeakMap<Api, Set<string>>();
const mounted = new WeakMap<Api, RegisteredRoute[]>();

/** Every route registered on `api` so far, in registration order (CR-122). */
export function registeredRoutes(api: Api): readonly RegisteredRoute[] {
  return mounted.get(api) ?? [];
}

function joinPath(prefix: string, path: string): string {
  const joined = `${prefix.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
  return joined.length > 1 ? joined.replace(/\/+$/, "") : joined;
}

/** Mounts `routes` under `prefix`, refusing any route without a permission (AC-F007-1). */
export function register(api: Api, prefix: string, routes: readonly ApiRoute[]): void {
  if (!registered.has(api))
    for (const [name, scheme] of Object.entries(SECURITY_SCHEMES))
      api.openAPIRegistry.registerComponent("securitySchemes", name, scheme);
  const seen = registered.get(api) ?? new Set<string>();
  const all = [...registeredRoutes(api)];
  const group = newApi();
  for (const route of routes) {
    const path = joinPath(prefix, route.path);
    const key = `${route.method.toUpperCase()} ${path}`;
    if (!isPermission(route.permission))
      throw new AppError(HTTP_ERRORS.routeWithoutPermission, { details: { route: key } });
    if (seen.has(key)) throw new AppError(HTTP_ERRORS.duplicateRoute, { details: { route: key } });
    seen.add(key);
    route.mount(group);
    all.push({
      method: route.method.toUpperCase(),
      path,
      permission: route.permission,
      config: route.config ?? null,
      recentSignIn: route.recentSignIn === true,
    });
  }
  registered.set(api, seen);
  mounted.set(api, all);
  api.route(prefix, group);
}
