/**
 * The BuildBase credential test (AC-F009-2): before anything is saved, setup
 * asks BuildBase whether the details work, with the routes production uses.
 * What the real server answers was checked on 2026-11-16 (CR-065, CR-009) and
 * 2026-11-21 (CR-117):
 *
 * - The organisation and client id must open a hosted sign-in request
 *   (`POST /api/v1/auth/request`, the route the SDK's AuthApi uses). BuildBase
 *   answers 200 with `success: false` and "Invalid client id" for a wrong
 *   client id, 200 with "Invalid redirect url" for a return address the auth
 *   client does not list, and 404 "Organization not found" for an unknown
 *   organisation.
 * - The client secret must pass the sign-in code exchange
 *   (`POST /api/v1/auth/token`, the route sign-in (T-014) spends a real code
 *   at). BuildBase checks the client, then the secret, then the code, so a
 *   code no sign-in issued is refused for the secret ("Invalid client
 *   secret", 400) when the secret is wrong and for the code otherwise; nothing
 *   is spent. There is no route that checks a client secret without a code:
 *   the OAuth introspection route authenticates OAuth clients, not this auth
 *   client's sign-in exchange.
 * - The org API token must belong to the organisation (`<orgId>:<secret>`)
 *   and be swapped for a session at `POST /api/v1/public/token/exchange` by
 *   `exchangeServiceToken`, exactly as background work does (CR-116): a
 *   refused token is the `apiToken` field.
 *
 * Only no answer, a 5xx or an answer we cannot read is
 * `dependency.unavailable`. Only BuildBase's answers are read, through zod;
 * the secrets are never logged or returned.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import { isLocalHost } from "../../config/index.ts";
import type { Fetch } from "../../observability/index.ts";
import { BUILDBASE_ERRORS } from "../buildbase/errors.ts";
import { exchangeServiceToken } from "../buildbase/service-exchange.ts";
import { SETUP_ERRORS } from "./errors.ts";
import { buildBasePublicSchema, type BuildBasePublic } from "./state.ts";

const STATUS_OK = 200;
const STATUS_REDIRECT = 300;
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

/** A sign-in code no sign-in issued: BuildBase refuses it, after checking the client secret. */
// An identifier, not the brand: it must not follow a rebrand (CR-120).
const SECRET_PROBE_CODE = "coldmailer-setup-check";
const SECRET = /secret/i;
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

type Field = "orgId" | "clientId" | "clientSecret" | "apiToken";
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
    if (REDIRECT.test(message)) throw returnUrlRefused(returnUrl);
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

/** In plain words, with the address itself: the wizard and Settings show the message as it is. */
function returnUrlRefused(returnUrl: string): AppError {
  return new AppError(SETUP_ERRORS.returnUrlRefused, {
    message: `BuildBase does not accept the redirect URL ${returnUrl} yet. In the BuildBase console, add ${returnUrl} to the redirect URLs of this app's web auth client (the Connect BuildBase step shows it with a Copy button), then press Test and save again.`,
    details: { returnUrl },
  });
}

/**
 * Whether the sign-in code exchange takes the client secret: a probe code
 * no sign-in issued is refused either way, and only a refusal that names the
 * secret is the secret's. The ids are the sign-in request's to judge.
 */
async function checkClientSecret(
  fetchImpl: Fetch,
  credentials: BuildBaseCredentials,
): Promise<Field[]> {
  const check = "client_secret";
  const { serverUrl, orgId, clientId, clientSecret } = credentials;
  const { status, body } = await ask(
    fetchImpl,
    check,
    new Request(`${serverUrl}/api/v1/auth/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: SECRET_PROBE_CODE, orgId, clientId, clientSecret }),
    }),
  );
  if (status >= STATUS_OK && status < STATUS_REDIRECT) return [];
  const answer = envelope.safeParse(body);
  if (!answer.success || answer.data.success !== false) throw unavailable(check, status);
  const { message = "" } = answer.data;
  // A 404 that names neither the organisation nor the client is the route missing.
  if (status === STATUS_NOT_FOUND && !ORGANISATION.test(message) && !CLIENT.test(message))
    throw unavailable(check, status);
  return SECRET.test(message) ? ["clientSecret"] : [];
}

/** Whether BuildBase swaps the org API token for a session, as background work does. */
async function checkApiToken(
  fetchImpl: Fetch,
  credentials: BuildBaseCredentials,
): Promise<Field[]> {
  try {
    await exchangeServiceToken(credentials.serverUrl, credentials.apiToken, fetchImpl);
    return [];
  } catch (error) {
    if (error instanceof AppError && error.code === BUILDBASE_ERRORS.apiTokenRefused.code)
      return ["apiToken"];
    throw error;
  }
}

/** The default test, against the BuildBase server the details name. */
export const testBuildBaseCredentials: BuildBaseCredentialTest = async (credentials, options) => {
  const { orgId, apiToken } = credentials;
  const tokenOfOrg = apiToken.startsWith(`${orgId}:`) && apiToken.length > orgId.length + 1;
  const [client, secret, token] = await Promise.all([
    checkSignInRequest(options.fetch, credentials, options.returnUrl),
    checkClientSecret(options.fetch, credentials),
    tokenOfOrg ? checkApiToken(options.fetch, credentials) : Promise.resolve<Field[]>(["apiToken"]),
  ]);
  const refused = new Set<Field>([...client, ...secret, ...token]);
  if (refused.size > 0)
    throw new AppError(SETUP_ERRORS.credentialsRefused, {
      details: { fields: [...refused].sort() },
    });
};
