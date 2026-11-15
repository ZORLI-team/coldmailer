/**
 * The sign-in API's Workers test harness: first-run setup done against the
 * fake BuildBase before each test, the real guards and caller resolver that
 * `routes/index.ts` installs, the facade's clock on the harness's FakeClock,
 * a workspace directory the test fills in, and request helpers that carry
 * the session cookie. Fake values only. By default each sign-in comes from
 * the browser that entered the setup code, so it carries the setup claim
 * cookie (D-024) and the first person to sign in becomes instance admin.
 */
import { newId, type Id } from "@ce/core/ids";
import type { FakeUser } from "@ce/testing/buildbase";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import {
  forgetServiceSessions,
  SESSION_KEY_PREFIX,
  setBuildBaseClock,
  setWorkspaceDirectory,
  WORKSPACE_HEADER,
  type WorkspaceDirectory,
} from "../../../../platform/buildbase/index.ts";
import {
  setupFor,
  useSetupHarness,
  type SetupHarness,
} from "../../../../platform/setup/fixtures/setup.ts";
import {
  API_ORIGIN,
  APP_ORIGIN,
  testApp,
  type LogLine,
  type TestAppOptions,
} from "../../../fixtures/http.ts";
import type { Api } from "../../../types.ts";
import { SETUP_CLAIM_COOKIE } from "../../setup/claim-cookie.ts";
import { SESSION_COOKIE } from "../cookie.ts";

export interface AuthApi extends SetupHarness {
  app: Api;
  logs: LogLine[];
  /** BuildBase workspace id to our `ws_` id, as T-015's provisioning will record it. */
  provisioned: Map<string, Id<"ws">>;
  /** A request with the session cookie (null: none) and, optionally, a workspace. */
  call(
    path: string,
    session: string | null,
    init?: RequestInit & { workspace?: string },
  ): Promise<Response>;
  /**
   * Signs `user` in through the hosted page's code and `POST /v1/auth/verify`,
   * with the setup claim cookie unless `setupClaim` is false.
   */
  signIn(
    user: FakeUser,
    options?: { setupClaim?: boolean },
  ): Promise<{ response: Response; sessionId: string }>;
}

/** Empties the session cache. */
export async function clearSessionCache(): Promise<void> {
  const listed = await env.CACHE.list({ prefix: SESSION_KEY_PREFIX });
  await Promise.all(listed.keys.map((key) => env.CACHE.delete(key.name)));
}

/** The cookie's value in a `Set-Cookie` header, or null. */
export function cookieValue(response: Response): string | null {
  const header = response.headers.get("set-cookie") ?? "";
  const match = new RegExp(`${SESSION_COOKIE}=([^;]*)`).exec(header);
  return match?.[1] ?? null;
}

export function useAuthApi(options: Omit<TestAppOptions, "setup"> = {}): AuthApi {
  const harness = useSetupHarness();
  const { app, logs } = testApp({ ...options, setup: "stored" });
  const provisioned = new Map<string, Id<"ws">>();
  const directory: WorkspaceDirectory = (_env, id) => Promise.resolve(provisioned.get(id) ?? null);
  let previous: { clock?: () => number; directory?: WorkspaceDirectory } = {};

  beforeAll(() => {
    previous = {
      clock: setBuildBaseClock(() => harness.clock.now()),
      directory: setWorkspaceDirectory(directory),
    };
  });
  afterAll(() => {
    if (previous.clock !== undefined) setBuildBaseClock(previous.clock);
    if (previous.directory !== undefined) setWorkspaceDirectory(previous.directory);
  });
  beforeEach(async () => {
    await setupFor(harness).saveBuildBase(
      harness.credentials(),
      { via: "token" },
      `${APP_ORIGIN}/`,
    );
  });
  afterEach(async () => {
    await clearSessionCache();
    forgetServiceSessions();
    provisioned.clear();
    logs.length = 0;
  });

  const call: AuthApi["call"] = async (path, session, init = {}) => {
    const { workspace, ...rest } = init;
    const headers = new Headers(rest.headers);
    if (session !== null) headers.set("Cookie", `${SESSION_COOKIE}=${session}`);
    if (workspace !== undefined) headers.set(WORKSPACE_HEADER, workspace);
    return await app.request(`${API_ORIGIN}${path}`, { ...rest, headers }, harness.workerEnv);
  };

  return Object.assign(harness, {
    app,
    logs,
    provisioned,
    call,
    async signIn(user: FakeUser, options: { setupClaim?: boolean } = {}) {
      const headers = new Headers({ "Content-Type": "application/json" });
      if (options.setupClaim !== false)
        headers.set("Cookie", `${SETUP_CLAIM_COOKIE}=${encodeURIComponent(harness.setupToken)}`);
      const response = await call("/v1/auth/verify", null, {
        method: "POST",
        headers,
        body: JSON.stringify({ code: harness.fake.issueSignInCode(user._id) }),
      });
      return { response, sessionId: cookieValue(response) ?? "" };
    },
  });
}

/** Marks a BuildBase workspace as provisioned, with a new `ws_` id. */
export function provision(api: AuthApi, buildBaseWorkspaceId: string): Id<"ws"> {
  const id = newId("ws");
  api.provisioned.set(buildBaseWorkspaceId, id);
  return id;
}
