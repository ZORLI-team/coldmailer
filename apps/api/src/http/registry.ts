/**
 * The HTTP route registry (AC-F007-1, CL-SEC-01). Every route is defined with
 * `defineRoute`, naming a permission key or `public`, and mounted with
 * `register(api, prefix, routes)` from `src/http/routes/index.ts`. `register`
 * refuses a route without a valid permission, and a route registered twice,
 * so the Worker fails at start-up instead of serving an unguarded route.
 *
 * Every non-public route runs the permission guard before its handler. Until
 * T-014 installs the BuildBase guard here, the guard refuses every request
 * (`auth.signed_out`): a protected route is never open by default.
 */
import { OpenAPIHono, type RouteConfig, type RouteHandler } from "@hono/zod-openapi";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { describeIssues } from "@ce/core/validation";
import type { Context, MiddlewareHandler } from "hono";
import { HTTP_ERRORS } from "./errors.ts";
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

function guardFor(permission: Permission): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (permission !== PUBLIC) await permissionGuard(c, permission);
    await next();
  };
}

export interface RouteDefinition<R extends RouteConfig> {
  route: R;
  permission: Permission;
  handler: RouteHandler<R, AppEnv>;
}

/** A route ready to register: its OpenAPI config and permission, with the typed handler kept inside. */
export interface ApiRoute {
  readonly method: string;
  readonly path: string;
  readonly permission: unknown;
  mount(app: Api): void;
}

export function defineRoute<R extends RouteConfig>(definition: RouteDefinition<R>): ApiRoute {
  const { route, permission, handler } = definition;
  return {
    method: route.method,
    path: route.path,
    permission,
    mount: (app) => {
      const guarded = {
        ...route,
        middleware: [guardFor(permission)],
        "x-permission": permission,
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

const registered = new WeakMap<Api, Set<string>>();

function joinPath(prefix: string, path: string): string {
  const joined = `${prefix.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
  return joined.length > 1 ? joined.replace(/\/+$/, "") : joined;
}

/** Mounts `routes` under `prefix`, refusing any route without a permission (AC-F007-1). */
export function register(api: Api, prefix: string, routes: readonly ApiRoute[]): void {
  const seen = registered.get(api) ?? new Set<string>();
  const group = newApi();
  for (const route of routes) {
    const key = `${route.method.toUpperCase()} ${joinPath(prefix, route.path)}`;
    if (!isPermission(route.permission))
      throw new AppError(HTTP_ERRORS.routeWithoutPermission, { details: { route: key } });
    if (seen.has(key)) throw new AppError(HTTP_ERRORS.duplicateRoute, { details: { route: key } });
    seen.add(key);
    route.mount(group);
  }
  registered.set(api, seen);
  api.route(prefix, group);
}
