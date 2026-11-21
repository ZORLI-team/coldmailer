/**
 * The BuildBase credential test (AC-F009-2): before anything is saved, setup
 * asks BuildBase whether the details work. What the real server answers was
 * checked on 2026-11-16 (CR-065, CR-009):
 *
 * - The organisation and client id must open a hosted sign-in request
 *   (`POST /api/v1/auth/request`, the route the SDK's AuthApi uses). BuildBase
 *   answers 200 with `success: false` and "Invalid client id" for a wrong
 *   client id, and 404 "Organization not found" for an unknown organisation.
 * - The org API token must belong to the organisation (`<orgId>:<secret>`) and
 *   be accepted as the Bearer on a documented server route, as
 *   `@buildbase/sdk/server` sends it: reading a subscriber that cannot exist
 *   (`GET /api/v1/server/subscribers/<address>`) answers 404
 *   `SUBSCRIBER_NOT_FOUND` for a valid token and 401 or 403 for a refused one.
 *   There is no org-token-for-session exchange to test.
 *
 * Only no answer, a 5xx or an answer we cannot read is
 * `dependency.unavailable`. The client secret can only be checked with a real
 * sign-in code, so the first sign-in (T-014) is its test; until then the setup
 * code still works and setup can be corrected. Only BuildBase's answers are
 * read, through zod; the secrets are never logged or returned.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import { isLocalHost } from "../../config/index.ts";
import type { Fetch } from "../../observability/index.ts";
import { SETUP_ERRORS } from "./errors.ts";
import { buildBasePublicSchema, type BuildBasePublic } from "./state.ts";

const STATUS_OK = 200;
const STATUS_REDIRECT = 300;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;
const STATUS_CLIENT_ERROR = 400;
const STATUS_SERVER_ERROR = 500;

function isSafeServerUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" || (url.protocol === "http:" && isLocalHost(url.hostname));
}

/** What the setup page sends; `serverUrl` loses any trailing slash. */
export const buildBaseCredentialsSchema = z.strictObject({
  serverUrl: z
    .string()
    .trim()
    .transform((value) => value.replace(/\/+$/, ""))
    .pipe(z.url().refine(isSafeServerUrl, "not an https URL")),
  orgId: buildBasePublicSchema.shape.orgId,
  clientId: z.string().trim().min(1),
  clientSecret: z.string().trim().min(1),
  apiToken: z.string().trim().min(1),
});
export type BuildBaseCredentials = z.infer<typeof buildBaseCredentialsSchema>;

/**
 * A change of BuildBase's details after setup (T-087): a secret left out
 * keeps the one saved in the vault, so it never has to be shown back.
 */
export const buildBaseChangesSchema = buildBaseCredentialsSchema.extend({
  clientSecret: buildBaseCredentialsSchema.shape.clientSecret.optional(),
  apiToken: buildBaseCredentialsSchema.shape.apiToken.optional(),
});
export type BuildBaseChanges = z.infer<typeof buildBaseChangesSchema>;

export function publicPart(credentials: BuildBaseCredentials): BuildBasePublic {
  const { serverUrl, orgId, clientId } = credentials;
  return { serverUrl, orgId, clientId };
}

export interface CredentialTestOptions {
  fetch: Fetch;
  /** Where the test sign-in request would send a person back; never visited. */
  returnUrl: string;
}

/** Throws `setup.credentials_refused` naming the fields BuildBase refused. */
export type BuildBaseCredentialTest = (
  credentials: BuildBaseCredentials,
  options: CredentialTestOptions,
) => Promise<void>;

/** An address no subscriber can have (`.invalid` is reserved), so a valid token reads 404. */
const TOKEN_PROBE_ADDRESS = "setup-check@coldmailer.invalid";
const SUBSCRIBER_NOT_FOUND = "SUBSCRIBER_NOT_FOUND";
const ORGANISATION = /organi[sz]ation/i;
const CLIENT = /client/i;
const REDIRECT = /redirect/i;

/** BuildBase's envelope: `{ success, message?, code?, data? }`. */
const envelope = z.object({
  success: z.boolean().optional(),
  message: z.string().optional(),
  code: z.string().optional(),
  data: z.unknown().optional(),
});
const signInRequestAnswer = z.object({
  success: z.literal(true).optional(),
  data: z.object({ redirectUrl: z.string().min(1) }),
});

type Field = "orgId" | "clientId" | "apiToken";
interface Answer {
  status: number;
  body: unknown;
}

function unavailable(check: string, status?: number, cause?: unknown): AppError {
  return new AppError(CORE_ERRORS.unavailable, {
    details: { service: "buildbase", check, ...(status === undefined ? {} : { status }) },
    ...(cause === undefined ? {} : { cause }),
  });
}

async function ask(fetchImpl: Fetch, check: string, request: Request): Promise<Answer> {
  let response: Response;
  try {
    response = await fetchImpl(request);
  } catch (error) {
    throw unavailable(check, undefined, error);
  }
  if (response.status >= STATUS_SERVER_ERROR) throw unavailable(check, response.status);
  return { status: response.status, body: await response.json().catch(() => null) };
}

/** The fields the sign-in request refused: none, the client id, or the organisation. */
async function checkSignInRequest(
  fetchImpl: Fetch,
  credentials: BuildBaseCredentials,
  returnUrl: string,
): Promise<Field[]> {
  const check = "sign_in_request";
  const { serverUrl, orgId, clientId } = credentials;
  const { status, body } = await ask(
    fetchImpl,
    check,
    new Request(`${serverUrl}/api/v1/auth/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId, clientId, redirect: { success: returnUrl, error: returnUrl } }),
    }),
  );
  const answer = envelope.safeParse(body);
  if (!answer.success) throw unavailable(check, status);
  const { success, message = "" } = answer.data;
  if (status >= STATUS_OK && status < STATUS_REDIRECT) {
    if (success !== false && signInRequestAnswer.safeParse(body).success) return [];
    if (success !== false) throw unavailable(check, status);
    // 200 with success false: "Invalid redirect url" when the return address
    // is not registered on the auth client; the ids themselves were accepted.
    if (REDIRECT.test(message))
      throw new AppError(SETUP_ERRORS.returnUrlRefused, { details: { returnUrl } });
    // 200 with success false: "Invalid client id".
    if (ORGANISATION.test(message) && !CLIENT.test(message)) return ["orgId"];
    return CLIENT.test(message) ? ["clientId"] : ["clientId", "orgId"];
  }
  if (success !== false) throw unavailable(check, status);
  // 404 "Organization not found with id ..."; a 404 that names nothing is a missing route.
  if (status === STATUS_NOT_FOUND) {
    if (ORGANISATION.test(message)) return ["orgId"];
    throw unavailable(check, status);
  }
  if (status >= STATUS_CLIENT_ERROR) return ["clientId", "orgId"];
  throw unavailable(check, status);
}

/** Whether BuildBase takes the org API token as the Bearer on a server route. */
async function checkApiToken(
  fetchImpl: Fetch,
  credentials: BuildBaseCredentials,
): Promise<Field[]> {
  const check = "api_token";
  const { serverUrl, apiToken } = credentials;
  const { status, body } = await ask(
    fetchImpl,
    check,
    new Request(
      `${serverUrl}/api/v1/server/subscribers/${encodeURIComponent(TOKEN_PROBE_ADDRESS)}`,
      { headers: { authorization: `Bearer ${apiToken}`, accept: "application/json" } },
    ),
  );
  if (status === STATUS_UNAUTHORIZED || status === STATUS_FORBIDDEN) return ["apiToken"];
  if (status >= STATUS_OK && status < STATUS_REDIRECT) return [];
  const answer = envelope.safeParse(body);
  if (status === STATUS_NOT_FOUND && answer.success && answer.data.code === SUBSCRIBER_NOT_FOUND)
    return [];
  throw unavailable(check, status);
}

/** The default test, against the BuildBase server the details name. */
export const testBuildBaseCredentials: BuildBaseCredentialTest = async (credentials, options) => {
  const { orgId, apiToken } = credentials;
  const tokenOfOrg = apiToken.startsWith(`${orgId}:`) && apiToken.length > orgId.length + 1;
  const [client, token] = await Promise.all([
    checkSignInRequest(options.fetch, credentials, options.returnUrl),
    tokenOfOrg ? checkApiToken(options.fetch, credentials) : Promise.resolve<Field[]>(["apiToken"]),
  ]);
  const refused = new Set<Field>([...client, ...token]);
  if (refused.size > 0)
    throw new AppError(SETUP_ERRORS.credentialsRefused, {
      details: { fields: [...refused].sort() },
    });
};
