/**
 * The Microsoft Graph v1.0 calls the adapter makes, over https only and only
 * to Graph's own host, with the mailbox's current access token. Graph's
 * answers map onto the shared mail errors: 401 and 403 are
 * `mail.unauthorized` (the coordinator refreshes the token or asks the
 * owner to reconnect), 429 `mail.rate_limited`, 5xx and network failures
 * `mail.unavailable`, other 4xx `mail.rejected`. A 404 is answered to the
 * caller as null, and a 410 to a delta read as `gone` (the sync state
 * expired). Every body is parsed with zod (CL-CODE-04); no token and no
 * message content appears in an error.
 */
import { AppError } from "@ce/core/errors";
import type { z } from "zod";
import { MAIL_ERRORS } from "../contract/errors.ts";
import { retryAfterSeconds } from "../contract/retry-after.ts";
import type { MailboxAdapterContext } from "../contract/types.ts";

export const GRAPH_ROOT = "https://graph.microsoft.com/v1.0";

const HTTP_OK = 200;
const HTTP_REDIRECT = 300;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

export interface GraphCall {
  readonly method?: "GET" | "POST" | "PATCH" | "DELETE";
  /** A path under `/v1.0`, or a full Graph URL (a delta or next link). */
  readonly url: string;
  readonly body?: unknown;
  /** A base64 MIME message, sent as `text/plain` (sendMail and reply). */
  readonly mime?: string;
  /** `Prefer: odata.maxpagesize=<n>`. */
  readonly pageSize?: number;
}

export interface GraphApi {
  /** The parsed JSON answer, or null for a 404. */
  json<Schema extends z.ZodType>(call: GraphCall, schema: Schema): Promise<z.output<Schema> | null>;
  /** Like `json`, but a 410 answers `gone`: a delta token Graph no longer keeps. */
  delta<Schema extends z.ZodType>(
    call: GraphCall,
    schema: Schema,
  ): Promise<z.output<Schema> | "gone" | null>;
  /** The answer's bytes (a message's MIME), or null for a 404. */
  bytes(call: GraphCall): Promise<Uint8Array | null>;
}

/** True for a URL on Graph's v1.0 endpoint, over https: the only place a link is followed. */
export function isGraphUrl(url: string): boolean {
  return url.startsWith(`${GRAPH_ROOT}/`) && URL.canParse(url);
}

function urlOf(call: GraphCall): string {
  const url = call.url.startsWith("/") ? `${GRAPH_ROOT}${call.url}` : call.url;
  if (!isGraphUrl(url))
    throw new AppError(MAIL_ERRORS.badResponse, { details: { reason: "not_graph_url" } });
  return url;
}

/** The mail error for a Graph status, or null for a success. */
export function errorForStatus(status: number, retryAfter?: number): AppError | null {
  if (status >= HTTP_OK && status < HTTP_REDIRECT) return null;
  const details = { status };
  if (status === HTTP_UNAUTHORIZED || status === HTTP_FORBIDDEN)
    return new AppError(MAIL_ERRORS.unauthorized, { details });
  if (status === HTTP_TOO_MANY)
    return new AppError(MAIL_ERRORS.rateLimited, {
      details: retryAfter === undefined ? details : { ...details, retryAfterSeconds: retryAfter },
    });
  if (status >= HTTP_SERVER_ERROR) return new AppError(MAIL_ERRORS.unavailable, { details });
  return new AppError(MAIL_ERRORS.rejected, { details });
}

function headersOf(call: GraphCall, token: string): Record<string, string> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (call.mime !== undefined) headers["content-type"] = "text/plain";
  else if (call.body !== undefined) headers["content-type"] = "application/json";
  if (call.pageSize !== undefined) headers["prefer"] = `odata.maxpagesize=${String(call.pageSize)}`;
  return headers;
}

function parse<Schema extends z.ZodType>(text: string, schema: Schema, path: string) {
  let json: unknown = null;
  if (text !== "") {
    try {
      json = JSON.parse(text);
    } catch {
      throw new AppError(MAIL_ERRORS.badResponse, { details: { path } });
    }
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AppError(MAIL_ERRORS.badResponse, { details: { path } });
  return parsed.data;
}

/** A Graph client for one mailbox. */
export function graphApi(context: MailboxAdapterContext): GraphApi {
  /** The response, or null for a 404 or (when `goneOk`) a 410 marked by status. */
  async function send(call: GraphCall, goneOk: boolean): Promise<Response | null> {
    const { credentials } = context;
    if (credentials.kind !== "oauth")
      throw new AppError(MAIL_ERRORS.unauthorized, { details: { reason: "not_oauth" } });
    const url = urlOf(call);
    const token = await credentials.accessToken();
    const init: RequestInit = { method: call.method ?? "GET", headers: headersOf(call, token) };
    if (call.mime !== undefined) init.body = call.mime;
    else if (call.body !== undefined) init.body = JSON.stringify(call.body);
    let response: Response;
    try {
      response = await context.fetch(url, init);
    } catch (error) {
      throw new AppError(MAIL_ERRORS.unavailable, { details: { reason: "network" }, cause: error });
    }
    if (response.status === HTTP_NOT_FOUND || (goneOk && response.status === HTTP_GONE)) {
      await response.body?.cancel();
      return response.status === HTTP_GONE ? response : null;
    }
    const failure = errorForStatus(response.status, retryAfterSeconds(response.headers));
    if (failure !== null) {
      await response.body?.cancel();
      throw failure;
    }
    return response;
  }
  const pathOf = (call: GraphCall) => call.url.split("?")[0] ?? "";

  return {
    async json(call, schema) {
      const response = await send(call, false);
      return response === null ? null : parse(await response.text(), schema, pathOf(call));
    },
    async delta(call, schema) {
      const response = await send(call, true);
      if (response === null) return null;
      if (response.status === HTTP_GONE) return "gone";
      return parse(await response.text(), schema, pathOf(call));
    },
    async bytes(call) {
      const response = await send(call, false);
      return response === null ? null : new Uint8Array(await response.arrayBuffer());
    },
  };
}
