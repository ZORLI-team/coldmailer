/**
 * How an outreach tool acts (AC-F049-2, docs/REFERENCE.md "Approvals and
 * autonomy for AI agents"): as the person who granted the agent, through the
 * API's own routes, in-process. Each call carries that person's BuildBase
 * session (from the agent's token) as the session cookie and the workspace
 * it names, so the routes' own guards decide: the same permissions,
 * mailbox visibility and approval rules as in the app, and the audit log
 * names the person. Nothing here reads D1 or skips a guard.
 */
import type { Id } from "@ce/core/ids";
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
}

export type OutreachToolContext = AgentToolContext<OutreachContext>;

type Json = Record<string, unknown>;
type Query = Record<string, string | number | undefined>;

/** The API, as the granting person in one workspace. */
export interface WorkspaceApi {
  get(path: string, query?: Query): Promise<Json>;
  send(method: "POST" | "PUT", path: string, body: unknown): Promise<Json>;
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
  error?: { code?: unknown; message?: unknown };
}

/** The route's refusal as a tool error the agent can act on: its status, code and message. */
async function refusal(response: Response): Promise<AgentToolError> {
  const body = (await response.json().catch(() => ({}))) as ApiError;
  const code = typeof body.error?.code === "string" ? body.error.code : "unknown";
  const message =
    typeof body.error?.message === "string" ? body.error.message : `Refused (${response.status}).`;
  const toolCode = TOOL_ERROR_CODES[response.status] ?? "server_error";
  return new AgentToolError(message, {
    code: toolCode,
    status: response.status,
    retryable: response.status >= SERVER_ERROR || toolCode === "rate_limited",
    details: { code },
  });
}

function withQuery(path: string, query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query))
    if (value !== undefined) params.set(name, String(value));
  const search = params.toString();
  return search === "" ? path : `${path}?${search}`;
}

/** The API as the agent's person in `workspace` (BuildBase's id), or the connection's workspace. */
export function workspaceApi(
  ctx: OutreachToolContext,
  workspace: string | undefined,
): WorkspaceApi {
  const target = workspace ?? ctx.workspaceId;
  if (target === undefined)
    throw new AgentToolError(
      "Name the workspace: call list_workspaces and pass its id as workspaceId.",
      { code: "bad_request", details: { code: "auth.workspace_required" } },
    );
  if (ctx.auth.sessionId === "")
    throw new AgentToolError("Sign in again: this token carries no session.", {
      code: "unauthorized",
    });
  const { dispatch, origin, correlationId } = ctx.custom;
  const call = async (method: string, path: string, body?: unknown): Promise<Json> => {
    const headers = new Headers({
      Cookie: `${SESSION_COOKIE}=${ctx.auth.sessionId}`,
      [WORKSPACE_HEADER]: target,
      [CORRELATION_HEADER]: correlationId,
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
    return await response.json<Json>();
  };
  return {
    get: (path, query) => call("GET", withQuery(path, query)),
    send: (method, path, body) => call(method, path, body),
  };
}
