/**
 * Swaps the org API token for a BuildBase session id at
 * `POST /api/v1/public/token/exchange` (`{ token, expiresIn }` answering
 * `{ sessionId, expiresIn, userId, orgId }`, per the HTTP API reference;
 * confirmed on the live server 2026-11-21). SDK 1.2 has no helper for this
 * route (its README calls it with `fetch`), so this is the one raw call left
 * for the service credential (CR-116). A refused token is
 * `buildbase.api_token_refused`; a server without the route (404), no answer,
 * a 5xx or an answer we cannot read is `dependency.unavailable`: there is no
 * fallback to sending the token itself. The token is never logged or returned.
 */
import { SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import type { Fetch } from "../../observability/index.ts";
import { serviceCallRefused } from "./service-session.ts";

const STATUS_BAD_REQUEST = 400;
const STATUS_FORBIDDEN = 403;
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
): Promise<string> {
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
  if (response.status >= STATUS_BAD_REQUEST && response.status <= STATUS_FORBIDDEN)
    throw serviceCallRefused("token_exchange", response.status);
  const parsed = exchangeAnswer.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success)
    throw new AppError(CORE_ERRORS.unavailable, {
      details: { service: "buildbase", check: "token_exchange", status: response.status },
    });
  return parsed.data;
}
