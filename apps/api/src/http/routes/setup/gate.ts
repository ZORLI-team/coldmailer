/**
 * The setup gate (AC-F009-1): until BuildBase details are saved, every route
 * except setup, health, `/config.json` (the app reads it to reach the setup
 * page) and `/openapi.json` answers 503 `setup.required`. Paths that match no
 * route still answer 404. Installed first by `registerRoutes`.
 */
import { AppError } from "@ce/core/errors";
import type { Context, MiddlewareHandler } from "hono";
import { matchedRoutes } from "hono/route";
import { isInstanceSetUp, SETUP_ERRORS } from "../../../platform/setup/index.ts";
import type { Api, AppEnv } from "../../types.ts";

export const SETUP_PREFIX = "/v1/setup";
export const OPEN_BEFORE_SETUP: readonly string[] = Object.freeze([
  "/health",
  "/config.json",
  "/openapi.json",
]);

/** Answers whether the instance is set up. */
export type SetupCheck = (c: Context<AppEnv>) => Promise<boolean>;

const storedSetup: SetupCheck = (c) => isInstanceSetUp(c.env);
const checks = new WeakMap<Api, SetupCheck>();

/** Replaces the check for one app; the HTTP layer's tests use an app already set up. */
export function setSetupCheck(api: Api, check: SetupCheck): void {
  checks.set(api, check);
}

function openBeforeSetup(path: string): boolean {
  return (
    OPEN_BEFORE_SETUP.includes(path) || path === SETUP_PREFIX || path.startsWith(`${SETUP_PREFIX}/`)
  );
}

/** Whether a registered route (not only middleware) matched the request. */
function routeMatched(c: Context<AppEnv>): boolean {
  return matchedRoutes(c).some((route) => route.method !== "ALL");
}

export function setupGate(api: Api): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!openBeforeSetup(c.req.path) && routeMatched(c)) {
      const check = checks.get(api) ?? storedSetup;
      if (!(await check(c))) throw new AppError(SETUP_ERRORS.required);
    }
    await next();
  };
}
