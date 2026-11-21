/**
 * The settings API's Workers test harness: a permission guard that records
 * what it checked, a caller resolver reading the workspace and user from test
 * headers, and the test sections added to the Worker's registry.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { migrate } from "../../../../events/fixtures/database.ts";
import { defineTestSections } from "../../../../platform/settings/fixtures/sections.ts";
import { settingsSections } from "../../../../platform/settings/index.ts";
import { API_ORIGIN, CONFIGURED, testApp } from "../../../fixtures/http.ts";
import { setPermissionGuard, type Permission, type PermissionGuard } from "../../../registry.ts";
import { setCallerResolver, type CallerResolver } from "../../events/caller.ts";

const WORKSPACE_HEADER = "X-Test-Workspace";
const USER_HEADER = "X-Test-User";
export const checked: Permission[] = [];
const previous: { guard?: PermissionGuard; resolver?: CallerResolver } = {};

export function useSettingsApi(): void {
  beforeAll(async () => {
    await migrate(env.DB);
    defineTestSections(settingsSections);
    previous.guard = setPermissionGuard((_c, permission) => {
      checked.push(permission);
      return Promise.resolve();
    });
    previous.resolver = setCallerResolver((c) => {
      const workspaceId = c.req.header(WORKSPACE_HEADER) as Id<"ws"> | undefined;
      if (workspaceId === undefined) return Promise.reject(new AppError(CORE_ERRORS.signedOut));
      return Promise.resolve({ workspaceId, userId: c.req.header(USER_HEADER) ?? null });
    });
  });
  afterAll(() => {
    if (previous.guard !== undefined) setPermissionGuard(previous.guard);
    if (previous.resolver !== undefined) setCallerResolver(previous.resolver);
  });
}

const { app } = testApp();
const bindings = { ...env, ...CONFIGURED };

export interface Caller {
  workspaceId: string;
  userId?: string;
}

/** A request as `caller` (null: nobody signed in). */
export function call(path: string, caller: Caller | null, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (caller !== null) {
    headers.set(WORKSPACE_HEADER, caller.workspaceId);
    if (caller.userId !== undefined) headers.set(USER_HEADER, caller.userId);
  }
  return app.request(`${API_ORIGIN}${path}`, { ...init, headers }, bindings);
}

export function put(path: string, caller: Caller | null, body: unknown) {
  return call(path, caller, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
