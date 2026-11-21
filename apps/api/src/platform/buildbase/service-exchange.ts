/**
 * Swaps the org API token for a BuildBase session id at
 * `POST /api/v1/public/token/exchange` (`{ token, expiresIn }` answering
 * `{ sessionId }`, the SDK README's server-side path). A refused token is
 * `buildbase.api_token_refused`; a server without the route (404) answers
 * null, so the caller sends the token as the Bearer instead. The token is
 * never logged or returned.
 */
import { SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import type { Fetch } from "../../observability/index.ts";
import { serviceCallRefused } from "./service-session.ts";

const STATUS_BAD_REQUEST = 400;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;
/** A day: the isolate asks again after SESSION_CACHE_SECONDS anyway. */
const EXCHANGED_SESSION_SECONDS = Math.max(SESSION_CACHE_SECONDS * 2, 86_400);

const exchangeAnswer = z.union([
  z.object({ sessionId: z.string().min(1) }).transform((answer) => answer.sessionId),
  z
    .object({ data: z.object({ sessionId: z.string().min(1) }) })
    .transform((answer) => answer.data.sessionId),
]);

export async function exchangeServiceToken(
  serverUrl: string,
  apiToken: string,
  fetchImpl: Fetch,
): Promise<string | null> {
  const url = `${serverUrl.replace(/\/+$/, "")}/api/v1/public/token/exchange`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: apiToken, expiresIn: EXCHANGED_SESSION_SECONDS }),
    });
  } catch (error) {
    throw new AppError(CORE_ERRORS.unavailable, {
      details: { service: "buildbase", check: "token_exchange" },
      cause: error,
    });
  }
  if (response.status === STATUS_NOT_FOUND) return null;
  if (response.status >= STATUS_BAD_REQUEST && response.status <= STATUS_FORBIDDEN)
    throw serviceCallRefused("token_exchange", response.status);
  const parsed = exchangeAnswer.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success)
    throw new AppError(CORE_ERRORS.unavailable, {
      details: { service: "buildbase", check: "token_exchange", status: response.status },
    });
  return parsed.data;
}
