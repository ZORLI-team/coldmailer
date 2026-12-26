/**
 * How an outreach tool acts (AC-F049-2, docs/REFERENCE.md "Approvals and
 * autonomy for AI agents"): as the person who granted the agent, through the
 * API's own routes, in-process. Each call carries that person's BuildBase
 * session (from the agent's token) as the session cookie and the workspace
 * it names, so the routes' own guards decide: the same permissions,
 * mailbox visibility and approval rules as in the app, and the audit log
 * names the person. Nothing here reads D1 or skips a guard. Every call is
 * marked as the agent's (`X-Written-By: agent`), so a reply's text it writes
 * is stored as the agent's and gets drafting's checks, not taken as the
 * person's own edit.
 */
import type { Id } from "@ce/core/ids";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../features/approval/written.ts";
import { CORRELATION_HEADER } from "../http/middleware/correlation.ts";
import { SESSION_COOKIE } from "../http/routes/auth/cookie.ts";
import {
  AgentToolError,
  WORKSPACE_HEADER,
  type AgentToolContext,
  type AgentToolErrorCode,
} from "../platform/buildbase/index.ts";

/** What every tool call gets as `ctx.custom`: the API to call, and where it is. */
export interface OutreachContext {
  /** Runs a request through the API's routes, as if it had arrived. */
  readonly dispatch: (request: Request) => Promise<Response>;
  /** The API's own origin. */
  readonly origin: string;
  /** The MCP request's correlation id, carried by every call it makes. */
  readonly correlationId: Id<"cor">;
  /** The app's origin, for the links tools answer (T-089); null when it cannot be known. */
  readonly appOrigin: string | null;
}

export type OutreachToolContext = AgentToolContext<OutreachContext>;

type Json = Record<string, unknown>;
type Query = Record<string, string | number | boolean | undefined>;
/** A query whose values may repeat (`?tag=a&tag=b`). */
export type SearchParams = Record<
  string,
  string | number | boolean | readonly (string | number | boolean)[] | undefined
>;

/** The API, as the granting person in one workspace. */
export interface WorkspaceApi {
  get(path: string, query?: Query): Promise<Json>;
  send(
    method: "POST" | "PUT" | "PATCH",
    path: string,
    body: unknown,
    headers?: Record<string, string>,
  ): Promise<Json>;
  /** Any method with a query and a body: the MCP route tools (CR-122); an empty answer is `{}`. */
  request(method: string, path: string, query?: SearchParams, body?: unknown): Promise<Json>;
  /** The app's origin, or null when it cannot be known (T-089). */
  readonly appOrigin: string | null;
  /** The app screen at `path` (`/campaigns/cmp_...`): absolute when the app's origin is known. */
  appUrl(path: string, query?: Query): string;
}

const TOOL_ERROR_CODES: Partial<Record<number, AgentToolErrorCode>> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "payload_too_large",
  422: "unprocessable",
  429: "rate_limited",
  503: "unavailable",
};
const SERVER_ERROR = 500;

interface ApiError {
  error?: {
    code?: unknown;
    kind?: unknown;
    message?: unknown;
    details?: unknown;
    correlationId?: unknown;
  };
}

/**
 * The message with what the agent needs to act on it, since some apps show
 * the model a failed tool's text and not its structured error.
 */
function actionable(message: string, issues: unknown, wait: unknown): string {
  const fields = Array.isArray(issues) ? issues.filter((issue) => typeof issue === "string") : [];
  return [
    message,
    ...(fields.length > 0 ? [`Fix these fields: ${fields.join("; ")}.`] : []),
    ...(typeof wait === "number" ? [`Try again in ${wait} seconds.`] : []),
  ].join(" ");
}

/**
 * The route's refusal as a tool error the agent can act on: its status, code
 * and message, the route's own details (which fields are wrong, for example;
 * already masked by AppError), how long to wait when the route says, and the
 * correlation id as `reference`, which finds the call in the logs (CR-184).
 * The route's failure kind says whether trying again can help.
 */
async function refusal(response: Response): Promise<AgentToolError> {
  const body = (await response.json().catch(() => ({}))) as ApiError;
  const code = typeof body.error?.code === "string" ? body.error.code : "unknown";
  const message =
    typeof body.error?.message === "string" ? body.error.message : `Refused (${response.status}).`;
  const kind = body.error?.kind;
  const { details, correlationId } = body.error ?? {};
  const given = typeof details === "object" && details !== null ? (details as Json) : {};
  const wait = given["retryAfterSeconds"];
  const toolCode = TOOL_ERROR_CODES[response.status] ?? "server_error";
  return new AgentToolError(actionable(message, given["issues"], wait), {
    code: toolCode,
    status: response.status,
    retryable:
      typeof kind === "string"
        ? kind === "retryable"
        : response.status >= SERVER_ERROR || toolCode === "rate_limited",
    ...(typeof wait === "number" ? { retryAfter: wait } : {}),
    details: {
      ...given,
      code,
      ...(typeof correlationId === "string" && correlationId !== ""
        ? { reference: correlationId }
        : {}),
    },
  });
}

function withQuery(path: string, query: SearchParams = {}): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query))
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value])
      params.append(name, String(item));
  const search = params.toString();
  return search === "" ? path : `${path}?${search}`;
}

/** Fails unless the agent's token carries the person's BuildBase session. */
export function requireSession(ctx: OutreachToolContext): void {
  if (ctx.auth.sessionId === "")
    throw new AgentToolError("Sign in again: this token carries no session.", {
      code: "unauthorized",
    });
}

/** The API as the agent's person in `target`, BuildBase's id of a workspace (`./tools/workspace-choice.ts`). */
export function workspaceApi(ctx: OutreachToolContext, target: string): WorkspaceApi {
  requireSession(ctx);
  const { dispatch, origin, correlationId, appOrigin } = ctx.custom;
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ): Promise<Json> => {
    const headers = new Headers({
      ...extra,
      Cookie: `${SESSION_COOKIE}=${ctx.auth.sessionId}`,
      [WORKSPACE_HEADER]: target,
      [CORRELATION_HEADER]: correlationId,
      [WRITTEN_BY_HEADER]: AGENT_WRITER,
    });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await dispatch(
      new Request(`${origin}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    if (!response.ok) throw await refusal(response);
    const text = await response.text();
    return text === "" ? {} : (JSON.parse(text) as Json);
  };
  return {
    get: (path, query) => call("GET", withQuery(path, query)),
    send: (method, path, body, headers) => call(method, path, body, headers),
    request: (method, path, query, body) => call(method, withQuery(path, query), body),
    appOrigin,
    appUrl: (path, query) => `${appOrigin ?? ""}${withQuery(path, query)}`,
  };
}
