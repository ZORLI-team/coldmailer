/**
 * The three Calendly API v2 calls a connection needs: whose token it is
 * (`GET /users/me`), subscribing to that person's bookings, and ending the
 * subscription. Calendly has no screen for webhooks, so the person pastes a
 * personal access token and the subscription is made for them, signed with
 * a key of ours. No token or key appears in an error.
 */
import { OUTBOUND_HTTP_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError, type ErrorCode } from "@ce/core/errors";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import { SCHEDULING_ERRORS } from "./errors.ts";

export const CALENDLY_API = "https://api.calendly.com";
const SUBSCRIPTIONS = `${CALENDLY_API}/webhook_subscriptions`;
const EVENTS = ["invitee.created", "invitee.canceled"];
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

export type CalendlyFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface CalendlyAccount {
  readonly uri: string;
  readonly name: string;
  readonly organization: string;
}

const userSchema = z.object({
  resource: z.object({
    uri: z.string().min(1),
    name: z.string(),
    current_organization: z.string().min(1),
  }),
});
const subscriptionSchema = z.object({
  resource: z.object({ uri: z.string().startsWith(`${SUBSCRIPTIONS}/`) }),
});

function refusal(status: number): ErrorCode {
  if (status === HTTP_UNAUTHORIZED) return SCHEDULING_ERRORS.tokenRefused;
  if (status === HTTP_FORBIDDEN) return SCHEDULING_ERRORS.tokenScopes;
  if (status === HTTP_TOO_MANY || status >= HTTP_SERVER_ERROR) return SCHEDULING_ERRORS.unavailable;
  return SCHEDULING_ERRORS.subscribeRefused;
}

async function call(
  fetcher: CalendlyFetch,
  token: string,
  request: { method: string; url: string; body?: unknown },
): Promise<Response> {
  try {
    return await fetcher(request.url, {
      method: request.method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(request.body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
      signal: AbortSignal.timeout(OUTBOUND_HTTP_TIMEOUT_SECONDS * MS_PER_SECOND),
    });
  } catch (error) {
    throw new AppError(SCHEDULING_ERRORS.unavailable, {
      details: { reason: "network" },
      cause: error,
    });
  }
}

async function answerOf<Schema extends z.ZodType>(
  response: Response,
  schema: Schema,
): Promise<z.output<Schema>> {
  if (!response.ok) {
    await response.body?.cancel();
    throw new AppError(refusal(response.status), { details: { status: response.status } });
  }
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success)
    throw new AppError(SCHEDULING_ERRORS.unavailable, { details: { reason: "unreadable" } });
  return parsed.data;
}

/** Whose token it is. */
export async function calendlyAccount(
  fetcher: CalendlyFetch,
  token: string,
): Promise<CalendlyAccount> {
  const response = await call(fetcher, token, { method: "GET", url: `${CALENDLY_API}/users/me` });
  const { resource } = await answerOf(response, userSchema);
  return { uri: resource.uri, name: resource.name, organization: resource.current_organization };
}

/** Has the account's bookings posted to `callbackUrl`; answers the subscription's address. */
export async function subscribeCalendly(
  fetcher: CalendlyFetch,
  token: string,
  subscription: { account: CalendlyAccount; callbackUrl: string; signingKey: string },
): Promise<string> {
  const { account, callbackUrl, signingKey } = subscription;
  const response = await call(fetcher, token, {
    method: "POST",
    url: SUBSCRIPTIONS,
    body: {
      url: callbackUrl,
      events: EVENTS,
      organization: account.organization,
      user: account.uri,
      scope: "user",
      signing_key: signingKey,
    },
  });
  return (await answerOf(response, subscriptionSchema)).resource.uri;
}

/** Ends the subscription; one that is already gone counts as ended. */
export async function unsubscribeCalendly(
  fetcher: CalendlyFetch,
  token: string,
  subscriptionUri: string,
): Promise<void> {
  if (!subscriptionUri.startsWith(`${SUBSCRIPTIONS}/`)) return;
  const response = await call(fetcher, token, { method: "DELETE", url: subscriptionUri });
  await response.body?.cancel();
  if (response.ok || response.status === HTTP_NOT_FOUND) return;
  throw new AppError(refusal(response.status), { details: { status: response.status } });
}
