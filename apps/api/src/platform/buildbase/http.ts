/**
 * BuildBase's routes as the facade calls them, through `@buildbase/sdk`'s
 * root entry (CR-011; CR-116: the SDK wherever it has the call):
 *
 * - the profile and sign-out: `AuthApi.getProfile` and `AuthApi.logout`
 *   (`GET /api/v1/public/profile`, `POST /api/v1/public/logout`, `x-session-id`);
 * - a workspace, its members and what the session's person may do there:
 *   `BuildBase().withSession(id).workspace.get`, `.users.list` and
 *   `.workspace.permissions` (resolved by BuildBase itself, at
 *   `GET /api/v1/public/workspaces/{id}/permissions/me`);
 * - the organisation's settings: `SettingsApi.getSettings`.
 *
 * The code exchange (`POST /api/v1/auth/token`) stays a `fetch`: SDK 1.2 has
 * no server-side helper for it (its README and the pinned hono example call
 * the route themselves).
 *
 * The clients are built for each facade, which lives for one request or job,
 * with its `fetch` (the correlated one on the Worker); nothing is shared
 * across requests. Background work passes the service credential, whose
 * session (exchanged for the org API token) the SDK sends as `x-session-id`.
 *
 * Every answer is parsed with zod, leniently where BuildBase's shapes vary
 * (the profile: `_id` or `id`, a null name or email, a nested user or a data
 * envelope). A 401 on a person's session means BuildBase ended it
 * (`auth.signed_out`); on the service credential it is
 * `buildbase.api_token_refused`. No answer, a 5xx or an answer we cannot read
 * is `dependency.unavailable`. No secret is logged or returned.
 */
import { ApiVersion, AuthApi, BuildBase, SettingsApi, type BuildBaseResult } from "@buildbase/sdk";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import type { Fetch } from "../../observability/index.ts";
import { BUILDBASE_ERRORS } from "./errors.ts";
import { serviceCallRefused, type ServiceSession } from "./service-session.ts";

const STATUS_BAD_REQUEST = 400;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;

/** BuildBase answers `{ success, data }` envelopes on some routes and the bare object on others. */
export function enveloped<T>(schema: z.ZodType<T>): z.ZodType<T> {
  const wrapped = z.object({ data: schema }).transform((answer): T => answer.data);
  return z.union([wrapped, schema]);
}

const sessionAnswer = z.object({ data: z.object({ sessionId: z.string().min(1) }) });
/**
 * The profile as BuildBase answers it: the bare user, `{ data }` or `{ data: { user } }`.
 * Fields beyond the id are read leniently (a hosted sign-in can leave the name null),
 * so a person is never locked out because an optional field is missing.
 */
const profileUser = z
  .object({
    _id: z.string().min(1).optional(),
    id: z.string().min(1).optional(),
    email: z.string().nullish(),
    name: z.string().nullish(),
  })
  .refine((user) => user._id !== undefined || user.id !== undefined, { path: ["_id"] })
  .transform((user) => ({
    _id: (user._id ?? user.id) as string,
    email: user.email ?? "",
    ...(user.name === null || user.name === undefined || user.name === ""
      ? {}
      : { name: user.name }),
  }));
const profileAnswer = z.union([
  z.object({ data: z.object({ user: profileUser }) }).transform((answer) => answer.data.user),
  z.object({ user: profileUser }).transform((answer) => answer.user),
  enveloped(profileUser),
]);
const idOf = z
  .union([z.string(), z.object({ _id: z.string() })])
  .transform((value) => (typeof value === "string" ? value : value._id));
const workspaceAnswer = enveloped(
  z.object({
    _id: z.string().min(1),
    createdBy: idOf.nullish(),
    permissions: z.record(z.string(), z.array(z.string())).optional(),
  }),
);
const membersAnswer = enveloped(z.array(z.object({ user: idOf, role: z.string() })));
const settingsAnswer = enveloped(
  z.object({
    workspace: z
      .object({
        permissions: z.record(z.string(), z.array(z.string())).optional(),
        customPermissions: z.array(z.object({ key: z.string() })).optional(),
      })
      .optional(),
  }),
);
const permissionsAnswer = enveloped(
  z.object({
    role: z.string().nullable(),
    isOwner: z.boolean(),
    permissions: z.array(z.string()),
  }),
);

export type BuildBaseProfile = z.infer<typeof profileAnswer>;
export type BuildBaseWorkspace = z.infer<typeof workspaceAnswer>;
export type BuildBaseMembers = z.infer<typeof membersAnswer>;
export type BuildBaseOrgSettings = z.infer<typeof settingsAnswer>;
/** What BuildBase says a person may do in a workspace: platform keys and the organisation's own. */
export type BuildBasePermissions = z.infer<typeof permissionsAnswer>;

export interface BuildBaseServer {
  serverUrl: string;
  orgId: string;
  clientId: string;
}

/** Who asks: a person's session id, or the service credential for background work. */
export type BuildBaseCaller = string | ServiceSession;

export interface BuildBaseHttp {
  /** Swaps a hosted sign-in code for a session id; `auth.sign_in_failed` when BuildBase refuses. */
  exchangeCode(code: string, clientSecret: string): Promise<string>;
  profile(sessionId: string): Promise<BuildBaseProfile>;
  /** Ends the session at BuildBase; an already-ended session is fine. */
  signOut(sessionId: string): Promise<void>;
  /** The workspace as the caller sees it, or null when it is not theirs to see. */
  workspace(caller: BuildBaseCaller, workspaceId: string): Promise<BuildBaseWorkspace | null>;
  members(caller: BuildBaseCaller, workspaceId: string): Promise<BuildBaseMembers | null>;
  /** What the caller's person may do in the workspace, or null when it is not theirs to see. */
  permissions(caller: BuildBaseCaller, workspaceId: string): Promise<BuildBasePermissions | null>;
  orgSettings(): Promise<BuildBaseOrgSettings>;
}

/** The field paths an answer got wrong (names only, never values), to tell a changed answer apart. */
function fieldsOf(error: z.ZodError): string {
  const paths = error.issues.map((issue) => issue.path.join(".") || "(root)");
  return [...new Set(paths)].slice(0, 5).join(",");
}

export function unavailable(
  check: string,
  status?: number,
  cause?: unknown,
  fields?: string,
): AppError {
  return new AppError(CORE_ERRORS.unavailable, {
    details: {
      service: "buildbase",
      check,
      ...(status === undefined ? {} : { status }),
      ...(fields === undefined ? {} : { fields }),
    },
    ...(cause === undefined ? {} : { cause }),
  });
}

/**
 * The HTTP status of an error the SDK threw, or undefined when BuildBase did
 * not answer (no connection, a timeout, an answer that was not JSON). The SDK
 * puts it on `status`, or on `httpStatus` for a credit hold's refusals, where
 * `status` is the hold's own state.
 */
export function statusOf(error: unknown): number | undefined {
  if (!(error instanceof Error)) return undefined;
  for (const field of ["httpStatus", "status"] as const) {
    const value: unknown = Reflect.get(error, field);
    if (typeof value === "number") return value;
  }
  return undefined;
}

/** Parses an SDK answer; one we cannot read is `dependency.unavailable`. */
export function parsed<T>(check: string, answer: unknown, schema: z.ZodType<T>): T {
  const result = schema.safeParse(answer);
  if (!result.success) throw unavailable(check, undefined, undefined, fieldsOf(result.error));
  return result.data;
}

/** The SDK's `fetch` option: ours, so every call carries the correlation id (and tests reach the fake). */
export function sdkFetch(fetchImpl: Fetch): typeof fetch {
  return (input, init) => fetchImpl(input, init);
}

/** The SDK's server client for one facade: per request or job, never shared across them. */
export function buildBaseClient(
  server: Pick<BuildBaseServer, "serverUrl" | "orgId">,
  fetchImpl: Fetch,
): BuildBaseResult {
  return BuildBase({
    serverUrl: server.serverUrl.replace(/\/+$/, ""),
    orgId: server.orgId,
    fetch: sdkFetch(fetchImpl),
  });
}

/** The session id a caller's calls run on. */
export function sessionOf(caller: BuildBaseCaller): string {
  return typeof caller === "string" ? caller : caller.sessionId;
}

/**
 * Runs an SDK call for a caller and maps BuildBase's refusals: a 401 is a
 * signed-out person or a refused service credential; a 403 or 404 is null
 * (not theirs to see); anything else is `dependency.unavailable`.
 */
async function asCaller<T>(
  check: string,
  caller: BuildBaseCaller,
  run: () => Promise<T>,
): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    const status = statusOf(error);
    if (status === STATUS_UNAUTHORIZED) {
      if (typeof caller !== "string") throw serviceCallRefused(check, status);
      throw new AppError(CORE_ERRORS.signedOut);
    }
    if (status === STATUS_FORBIDDEN || status === STATUS_NOT_FOUND) return null;
    throw unavailable(check, status, error);
  }
}

export function createBuildBaseHttp(server: BuildBaseServer, fetchImpl: Fetch): BuildBaseHttp {
  const serverUrl = server.serverUrl.replace(/\/+$/, "");
  const client = buildBaseClient(server, fetchImpl);
  // `AuthApi` and `SettingsApi` take the base client's options (`IBaseApiConfig`), `fetch` included.
  const base = {
    serverUrl,
    version: ApiVersion.V1,
    orgId: server.orgId,
    fetch: sdkFetch(fetchImpl),
  };
  const auth = new AuthApi(base);

  return Object.freeze({
    async exchangeCode(code, clientSecret) {
      const { orgId, clientId } = server;
      let response: Response;
      try {
        response = await fetchImpl(`${serverUrl}/api/v1/auth/token`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code, orgId, clientId, clientSecret }),
        });
      } catch (error) {
        throw unavailable("code_exchange", undefined, error);
      }
      if (response.status >= STATUS_BAD_REQUEST && response.status <= STATUS_FORBIDDEN)
        throw new AppError(BUILDBASE_ERRORS.signInFailed, {
          details: { reason: response.status === STATUS_UNAUTHORIZED ? "client" : "code" },
        });
      if (!response.ok) throw unavailable("code_exchange", response.status);
      const answer: unknown = await response.json().catch(() => null);
      return parsed("code_exchange", answer, sessionAnswer).data.sessionId;
    },
    async profile(sessionId) {
      const answer = await asCaller("profile", sessionId, () => auth.getProfile(sessionId));
      if (answer === null) throw new AppError(CORE_ERRORS.signedOut);
      return parsed("profile", answer, profileAnswer);
    },
    async signOut(sessionId) {
      try {
        await auth.logout(sessionId);
      } catch (error) {
        const status = statusOf(error);
        if (status !== STATUS_UNAUTHORIZED) throw unavailable("sign_out", status, error);
      }
    },
    async workspace(caller, workspaceId) {
      const check = "workspace";
      const answer = await asCaller(check, caller, () =>
        client.withSession(sessionOf(caller)).workspace.get(workspaceId),
      );
      return answer === null ? null : parsed(check, answer, workspaceAnswer);
    },
    async members(caller, workspaceId) {
      const check = "workspace_members";
      const answer = await asCaller(check, caller, () =>
        client.withSession(sessionOf(caller)).users.list(workspaceId),
      );
      return answer === null ? null : parsed(check, answer, membersAnswer);
    },
    async permissions(caller, workspaceId) {
      const check = "workspace_permissions";
      const answer = await asCaller(check, caller, () =>
        client.withSession(sessionOf(caller)).workspace.permissions(workspaceId),
      );
      return answer === null ? null : parsed(check, answer, permissionsAnswer);
    },
    async orgSettings() {
      const check = "org_settings";
      let answer: unknown;
      try {
        answer = await new SettingsApi(base).getSettings();
      } catch (error) {
        throw unavailable(check, statusOf(error), error);
      }
      return parsed(check, answer, settingsAnswer);
    },
  } satisfies BuildBaseHttp);
}
