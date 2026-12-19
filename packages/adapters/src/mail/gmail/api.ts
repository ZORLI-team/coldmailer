/**
 * The Gmail API v1 calls the adapter makes, over https only, with the
 * mailbox's current access token. Google's answers map onto the shared mail
 * errors: 401 and 403 are `mail.unauthorized` (the coordinator refreshes the
 * token or asks the owner to reconnect), 429 `mail.rate_limited`, 5xx and
 * network failures `mail.unavailable`, other 4xx `mail.rejected`. A 404 is
 * answered to the caller, which decides what a missing history position or
 * message means. Every body is parsed with zod (CL-CODE-04); no token and
 * no message content appears in an error.
 */
import { AppError } from "@ce/core/errors";
import type { z } from "zod";
import { MAIL_ERRORS } from "../contract/errors.ts";
import { retryAfterSeconds } from "../contract/retry-after.ts";
import type { MailboxAdapterContext } from "../contract/types.ts";

export const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

const HTTP_OK = 200;
const HTTP_REDIRECT = 300;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

export interface GmailCall {
  readonly method?: "GET" | "POST";
  readonly path: string;
  readonly query?: Readonly<Record<string, string | readonly string[]>>;
  readonly body?: unknown;
}

export type GmailApi = <Schema extends z.ZodType>(
  call: GmailCall,
  schema: Schema,
) => Promise<z.output<Schema> | null>;

function urlOf(call: GmailCall): string {
  const url = new URL(`${GMAIL_API}${call.path}`);
  for (const [name, value] of Object.entries(call.query ?? {}))
    for (const each of typeof value === "string" ? [value] : value)
      url.searchParams.append(name, each);
  return url.toString();
}

/** The mail error for a Google status, or null for a success. */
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

/** A Gmail API client for one mailbox; answers null for a 404. */
export function gmailApi(context: MailboxAdapterContext): GmailApi {
  return async (call, schema) => {
    const { credentials } = context;
    if (credentials.kind !== "oauth")
      throw new AppError(MAIL_ERRORS.unauthorized, { details: { reason: "not_oauth" } });
    const token = await credentials.accessToken();
    const init: RequestInit = {
      method: call.method ?? "GET",
      headers: {
        authorization: `Bearer ${token}`,
        ...(call.body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
    };
    let response: Response;
    try {
      response = await context.fetch(urlOf(call), init);
    } catch (error) {
      throw new AppError(MAIL_ERRORS.unavailable, {
        details: { reason: "network" },
        cause: error,
      });
    }
    if (response.status === HTTP_NOT_FOUND) {
      await response.body?.cancel();
      return null;
    }
    const failure = errorForStatus(response.status, retryAfterSeconds(response.headers));
    if (failure !== null) {
      await response.body?.cancel();
      throw failure;
    }
    const text = await response.text();
    let json: unknown = null;
    if (text !== "") {
      try {
        json = JSON.parse(text);
      } catch {
        throw new AppError(MAIL_ERRORS.badResponse, { details: { path: call.path } });
      }
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success)
      throw new AppError(MAIL_ERRORS.badResponse, { details: { path: call.path } });
    return parsed.data;
  };
}
