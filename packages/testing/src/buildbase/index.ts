import { Hono } from "hono";
import type { Clock } from "../clock/index.ts";
import { systemClock, unixSeconds } from "../clock/index.ts";
import {
  FAKE_API_TOKEN,
  FAKE_CLIENT_ID,
  FAKE_CLIENT_SECRET,
  FAKE_HOLD_DEFAULT_SECONDS,
  FAKE_ORG_ID,
  FAKE_SERVICE_SESSION_SECONDS,
  FAKE_STARTING_CREDITS,
  FAKE_WEBHOOK_SECRET,
} from "../fixtures/buildbase.ts";
import {
  authRoutes,
  issueSignInCode,
  profileRoutes,
  startServiceSession,
  startUserSession,
} from "./auth-routes.ts";
import { contentRoutes } from "./content-routes.ts";
import type { FakeBuildBaseConfig, FakeCore, FakeEnv } from "./core.ts";
import { bearer, createCore, liveSession, refuse } from "./core.ts";
import { creditRoutes } from "./credit-routes.ts";
import { planRoutes } from "./plan-routes.ts";
import type {
  FakeBuildBaseState,
  FakeCollectionRecord,
  FakeMember,
  FakePlan,
  FakeUser,
  FakeWorkspace,
} from "./state.ts";
import { emptyState, isoAt } from "./state.ts";
import type { SignedWebhook, WebhookTarget } from "./webhooks.ts";
import { deliverWebhook, signWebhook } from "./webhooks.ts";
import { FAKE_ROLES, workspaceRoutes } from "./workspace-routes.ts";

export type * from "./state.ts";
export type { FakeBuildBaseConfig } from "./core.ts";
export type { SignedWebhook, SignWebhookInput, WebhookTarget } from "./webhooks.ts";
export { deliverWebhook, signWebhook } from "./webhooks.ts";
export { FAKE_ROLES } from "./workspace-routes.ts";

export interface FakeBuildBaseOptions extends Partial<FakeBuildBaseConfig> {
  clock?: Clock;
  /** Where the fake says it lives (hosted sign-in links); `serveFakes` sets the real one. */
  baseUrl?: string;
}

export interface FakeBuildBase {
  /** The Hono app; serve it on a port, or call `fetch` in-process. */
  app: Hono;
  /** A fetch that answers from the fake in-process: pass it as the SDK's `fetch` option. */
  fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  readonly baseUrl: string;
  setBaseUrl(url: string): void;
  config: FakeBuildBaseConfig;
  state: FakeBuildBaseState;
  addUser(input: { email: string; name?: string }): FakeUser;
  addWorkspace(input: {
    name: string;
    createdBy: string;
    permissions?: Record<string, string[]>;
  }): FakeWorkspace;
  addMember(workspaceId: string, userId: string, role: string): FakeMember;
  setCollection(slug: string, records: Record<string, unknown>[]): FakeCollectionRecord[];
  /** Sets the organisation's role map (`settings.workspace.permissions`). */
  setOrgPermissions(permissions: Record<string, string[]>): void;
  /** Puts the workspace on a plan: its features and limit ceilings (`-1` unlimited). */
  setPlan(workspaceId: string, plan: FakePlan): void;
  /** A one-time code, as the hosted sign-in page hands back for this person. */
  issueSignInCode(userId: string): string;
  /** Skips the code: a live session for this person. */
  signIn(userId: string): string;
  /** A live service session, as `POST /api/v1/public/token/exchange` gives for the org API token. */
  serviceSession(): string;
  /** Ends a session, so BuildBase answers 401 for it from now on. */
  revokeSession(sessionId: string): void;
  /** Requests answered so far whose path contains `fragment`. */
  requestsTo(fragment: string): FakeBuildBaseState["requests"];
  webhooks: {
    sign(event: string, data: unknown): Promise<SignedWebhook>;
    send(target: WebhookTarget, event: string, data: unknown): Promise<Response>;
  };
}

/** An in-memory BuildBase that answers the routes the SDK 1.2 server code calls. */
export function createFakeBuildBase(options: FakeBuildBaseOptions = {}): FakeBuildBase {
  const clock = options.clock ?? systemClock;
  const config: FakeBuildBaseConfig = {
    orgId: options.orgId ?? FAKE_ORG_ID,
    clientId: options.clientId ?? FAKE_CLIENT_ID,
    clientSecret: options.clientSecret ?? FAKE_CLIENT_SECRET,
    apiToken: options.apiToken ?? FAKE_API_TOKEN,
    webhookSecret: options.webhookSecret ?? FAKE_WEBHOOK_SECRET,
    serviceSessionSeconds: options.serviceSessionSeconds ?? FAKE_SERVICE_SESSION_SECONDS,
    holdDefaultSeconds: options.holdDefaultSeconds ?? FAKE_HOLD_DEFAULT_SECONDS,
    startingCredits: options.startingCredits ?? FAKE_STARTING_CREDITS,
  };
  const state = emptyState();
  const core = createCore(state, clock, config, options.baseUrl ?? "http://buildbase.fake");
  const app = buildApp(core);

  const fake: FakeBuildBase = {
    app,
    fetch: (input, init) => Promise.resolve(app.fetch(new Request(input, init))),
    get baseUrl() {
      return core.baseUrl;
    },
    setBaseUrl(url) {
      core.baseUrl = url.replace(/\/+$/, "");
    },
    config,
    state,
    addUser({ email, name }) {
      const user: FakeUser = {
        _id: core.newId(),
        name: name ?? email.split("@")[0] ?? email,
        email,
        role: "user",
        createdAt: isoAt(clock),
        updatedAt: isoAt(clock),
      };
      state.users.set(user._id, user);
      return user;
    },
    addWorkspace({ name, createdBy, permissions }) {
      const id = core.newId();
      const workspace: FakeWorkspace = {
        _id: id,
        workspaceId: id,
        name,
        createdBy,
        roles: FAKE_ROLES,
        features: {},
        permissions: permissions ?? {},
        createdAt: isoAt(clock),
        updatedAt: isoAt(clock),
      };
      state.workspaces.set(id, workspace);
      return workspace;
    },
    addMember(workspaceId, userId, role) {
      const user = state.users.get(userId);
      if (!user || !state.workspaces.has(workspaceId)) {
        throw new Error(`addMember: unknown workspace ${workspaceId} or user ${userId}`);
      }
      const member: FakeMember = { _id: core.newId(), workspace: workspaceId, user, role };
      state.members.push(member);
      return member;
    },
    setCollection(slug, records) {
      const collectionId = core.newId();
      const versionId = core.newId();
      const stored = records.map((data) => {
        const id = core.newId();
        return {
          _id: id,
          recordId: id,
          collectionId,
          versionId,
          archived: false,
          data,
          createdAt: isoAt(clock),
          updatedAt: isoAt(clock),
        };
      });
      state.collections.set(slug, stored);
      return stored;
    },
    setOrgPermissions(permissions) {
      state.orgPermissions = permissions;
    },
    setPlan(workspaceId, plan) {
      if (!state.workspaces.has(workspaceId))
        throw new Error(`setPlan: unknown workspace ${workspaceId}`);
      state.plans.set(workspaceId, plan);
    },
    issueSignInCode: (userId) => issueSignInCode(core, userId),
    signIn: (userId) => startUserSession(core, userId),
    serviceSession: () => startServiceSession(core),
    revokeSession(sessionId) {
      const session = state.sessions.get(sessionId);
      if (session) session.revoked = true;
    },
    requestsTo: (fragment) => state.requests.filter((request) => request.path.includes(fragment)),
    webhooks: {
      sign: (event, data) =>
        signWebhook({
          secret: config.webhookSecret,
          event,
          data,
          id: core.newToken("event"),
          timestamp: unixSeconds(clock),
        }),
      async send(target, event, data) {
        return deliverWebhook(target, await fake.webhooks.sign(event, data));
      },
    },
  };
  return fake;
}

function buildApp(core: FakeCore): Hono {
  const app = new Hono();
  app.use(async (c, next) => {
    const sessionId = c.req.header("x-session-id");
    const orgToken = bearer(c) === core.config.apiToken;
    core.state.requests.push({
      method: c.req.method,
      path: c.req.path,
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(orgToken ? { orgToken: true as const } : {}),
      at: core.clock.now(),
    });
    await next();
  });
  app.get("/health", (c) => c.json({ ok: true, fake: "buildbase" }));
  app.route("/", authRoutes(core));
  app.route("/", contentRoutes(core));

  const publicApi = new Hono<FakeEnv>();
  publicApi.use(async (c, next) => {
    if (c.req.path.endsWith(`/${core.config.orgId}/settings`)) {
      await next();
      return undefined;
    }
    // Only a session id is taken here, as on the real server: the org API token
    // itself as the Bearer is refused (checked 2026-11-21); background work
    // swaps it at `POST /api/v1/public/token/exchange` first.
    const session = liveSession(core, c.req.header("x-session-id"));
    if (!session) return refuse(c, 401, "Unauthorized - Please check your session");
    c.set("session", session);
    await next();
    return undefined;
  });
  publicApi.route("/", profileRoutes(core));
  publicApi.route("/", workspaceRoutes(core));
  publicApi.route("/", creditRoutes(core));
  publicApi.route("/", planRoutes(core));
  app.route("/api/v1/public", publicApi);
  return app;
}
