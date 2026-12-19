/**
 * The setup API's Workers test harness: an app whose gate reads the real
 * setup state, a caller resolver reading the signed-in user from a test
 * header (sign-in arrives with T-014), and request helpers.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { afterAll, beforeAll } from "vitest";
import { useSetupHarness, type SetupHarness } from "../../../../platform/setup/fixtures/setup.ts";
import { API_ORIGIN, testApp, type LogLine } from "../../../fixtures/http.ts";
import { BUILDBASE_ERRORS } from "../../../../platform/buildbase/index.ts";
import { setRecentSignInGuard, type RecentSignInGuard } from "../../../registry.ts";
import type { Api } from "../../../types.ts";
import { setCallerResolver, type CallerResolver } from "../../events/caller.ts";

const USER_HEADER = "X-Test-User";
/** Marks the test user's sign-in as too old for a sensitive change. */
export const STALE_SIGN_IN_HEADER = "X-Test-Stale-Sign-In";

export interface SetupApi extends SetupHarness {
  app: Api;
  logs: LogLine[];
  /** A request as `user` (null: nobody signed in). */
  call(path: string, user: string | null, init?: RequestInit): Promise<Response>;
  post(path: string, body: unknown, user?: string | null): Promise<Response>;
}

export function useSetupApi(): SetupApi {
  const harness = useSetupHarness();
  const { app, logs } = testApp({ setup: "stored" });
  let previous: CallerResolver | undefined;
  let previousGuard: RecentSignInGuard | undefined;
  beforeAll(() => {
    previousGuard = setRecentSignInGuard((c) =>
      c.req.header(STALE_SIGN_IN_HEADER) === undefined
        ? Promise.resolve()
        : Promise.reject(new AppError(BUILDBASE_ERRORS.recentSignInRequired)),
    );
    previous = setCallerResolver((c) => {
      const userId = c.req.header(USER_HEADER);
      if (userId === undefined) return Promise.reject(new AppError(CORE_ERRORS.signedOut));
      return Promise.resolve({ workspaceId: newId("ws"), userId });
    });
  });
  afterAll(() => {
    if (previous !== undefined) setCallerResolver(previous);
    if (previousGuard !== undefined) setRecentSignInGuard(previousGuard);
  });
  const call = async (path: string, user: string | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (user !== null) headers.set(USER_HEADER, user);
    return await app.request(`${API_ORIGIN}${path}`, { ...init, headers }, harness.workerEnv);
  };
  return Object.assign(harness, {
    app,
    logs,
    call,
    post: (path: string, body: unknown, user: string | null = null) =>
      call(path, user, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
  });
}
