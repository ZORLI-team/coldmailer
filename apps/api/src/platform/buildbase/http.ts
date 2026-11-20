/**
 * BuildBase's HTTP routes, called with `fetch` exactly as `@buildbase/sdk`
 * 1.2 calls them (same paths, headers and bodies). The SDK's session client,
 * `AuthApi` and permission helpers live only in its root entry, which the
 * lint rules keep out of apps/api until CR-011 is answered; the T-004 spike
 * proved these routes in workerd (docs/spikes/sdk-on-workers.md, gap 1).
 *
 * - the code exchange: `POST /api/v1/auth/token` (the pinned hono example's `exchangeCode`);
 * - the profile: `GET /api/v1/public/profile` with `x-session-id` (`users.getProfile()`);
 * - sign-out: `POST /api/v1/public/logout` with `x-session-id` (`AuthApi.logout`);
 * - what a member may do: the workspace, its members and the org settings,
 *   the three reads of the SDK's `permissions.check` (`permissions.ts`).
 *
 * The workspace and members reads are also made for background work with
 * the service credential (`service-session.ts`): the org API token as the
 * Bearer, as the SDK's server client sends it. Whether BuildBase takes an
 * org token on these `/api/v1/public` routes is not confirmed (CR-009).
 *
 * Every answer is parsed with zod. A 401 on a session route means BuildBase
 * ended the session (`auth.signed_out`); with the org API token it is
 * `buildbase.api_token_refused`. No answer, a 5xx or an answer we cannot read
 * is `dependency.unavailable`. No secret is logged or returned.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import type { Fetch } from "../../observability/index.ts";
import { BUILDBASE_ERRORS } from "./errors.ts";
import { serviceCallRefused, serviceHeaders, type ServiceSession } from "./service-session.ts";

const STATUS_BAD_REQUEST = 400;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;

/** BuildBase answers `{ success, data }` envelopes on some routes and the bare object on others. */
function enveloped<T>(schema: z.ZodType<T>): z.ZodType<T> {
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

export type BuildBaseProfile = z.infer<typeof profileAnswer>;
export type BuildBaseWorkspace = z.infer<typeof workspaceAnswer>;
export type BuildBaseMembers = z.infer<typeof membersAnswer>;
export type BuildBaseOrgSettings = z.infer<typeof settingsAnswer>;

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
  orgSettings(): Promise<BuildBaseOrgSettings>;
}

/** The field paths an answer got wrong (names only, never values), to tell a changed answer apart. */
function fieldsOf(error: z.ZodError): string {
  const paths = error.issues.map((issue) => issue.path.join(".") || "(root)");
  return [...new Set(paths)].slice(0, 5).join(",");
}

function unavailable(check: string, status?: number, cause?: unknown, fields?: string): AppError {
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

export function createBuildBaseHttp(server: BuildBaseServer, fetchImpl: Fetch): BuildBaseHttp {
  const base = server.serverUrl.replace(/\/+$/, "");

  async function send(check: string, path: string, init: RequestInit): Promise<Response> {
    try {
      return await fetchImpl(`${base}${path}`, init);
    } catch (error) {
      throw unavailable(check, undefined, error);
    }
  }

  async function read<T>(check: string, response: Response, schema: z.ZodType<T>): Promise<T> {
    if (!response.ok) throw unavailable(check, response.status);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success)
      throw unavailable(check, response.status, undefined, fieldsOf(parsed.error));
    return parsed.data;
  }

  const asSession = (sessionId: string) => ({ "x-session-id": sessionId });
  const json = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

  async function sessionRead<T>(
    check: string,
    path: string,
    caller: BuildBaseCaller,
    schema: z.ZodType<T>,
  ) {
    const service = typeof caller !== "string";
    const headers = service ? serviceHeaders(caller) : asSession(caller);
    const response = await send(check, path, { headers });
    if (response.status === STATUS_UNAUTHORIZED) {
      if (service) throw serviceCallRefused(check, response.status);
      throw new AppError(CORE_ERRORS.signedOut);
    }
    if (response.status === STATUS_FORBIDDEN || response.status === STATUS_NOT_FOUND) return null;
    return read(check, response, schema);
  }

  return Object.freeze({
    async exchangeCode(code, clientSecret) {
      const { orgId, clientId } = server;
      const response = await send(
        "code_exchange",
        "/api/v1/auth/token",
        json({ code, orgId, clientId, clientSecret }),
      );
      if (response.status >= STATUS_BAD_REQUEST && response.status <= STATUS_FORBIDDEN)
        throw new AppError(BUILDBASE_ERRORS.signInFailed, {
          details: { reason: response.status === STATUS_UNAUTHORIZED ? "client" : "code" },
        });
      return (await read("code_exchange", response, sessionAnswer)).data.sessionId;
    },
    async profile(sessionId) {
      const profile = await sessionRead(
        "profile",
        "/api/v1/public/profile",
        sessionId,
        profileAnswer,
      );
      if (profile === null) throw new AppError(CORE_ERRORS.signedOut);
      return profile;
    },
    async signOut(sessionId) {
      const response = await send("sign_out", "/api/v1/public/logout", {
        method: "POST",
        headers: asSession(sessionId),
      });
      if (!response.ok && response.status !== STATUS_UNAUTHORIZED)
        throw unavailable("sign_out", response.status);
    },
    workspace: (caller, workspaceId) =>
      sessionRead(
        "workspace",
        `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}`,
        caller,
        workspaceAnswer,
      ),
    members: (caller, workspaceId) =>
      sessionRead(
        "workspace_members",
        `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/users`,
        caller,
        membersAnswer,
      ),
    async orgSettings() {
      const path = `/api/v1/public/${encodeURIComponent(server.orgId)}/settings`;
      return read("org_settings", await send("org_settings", path, {}), settingsAnswer);
    },
  } satisfies BuildBaseHttp);
}
