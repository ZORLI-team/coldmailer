/**
 * The BuildBase credential test (AC-F009-2): before anything is saved, setup
 * asks BuildBase whether the details work.
 *
 * - The org API token must belong to the organisation (`<orgId>:<secret>`).
 * - The organisation and client id must open a hosted sign-in request
 *   (`POST /api/v1/auth/request`, the route the SDK's AuthApi uses).
 * - The org API token must buy a service session (`POST
 *   /api/v1/auth/service-session`, the org-token exchange the plan names;
 *   CR-009 asks BuildBase to confirm the route).
 *
 * The client secret can only be checked with a real sign-in code, so the
 * first sign-in (T-014) is its test; until then SETUP_TOKEN still works and
 * setup can be corrected. Only BuildBase's answers are read, through zod; the
 * secrets are never logged or returned.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import { isLocalHost } from "../../config/index.ts";
import type { Fetch } from "../../observability/index.ts";
import { SETUP_ERRORS } from "./errors.ts";
import { buildBasePublicSchema, type BuildBasePublic } from "./state.ts";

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

const signInRequestAnswer = z.object({ data: z.object({ redirectUrl: z.string().min(1) }) });
const serviceSessionAnswer = z.object({ data: z.object({ sessionId: z.string().min(1) }) });

type Verdict = "accepted" | "refused";

async function ask(
  fetchImpl: Fetch,
  check: string,
  request: Request,
  answer: z.ZodType,
  refusedWith: (status: number) => boolean,
): Promise<Verdict> {
  let response: Response;
  try {
    response = await fetchImpl(request);
  } catch (error) {
    throw new AppError(CORE_ERRORS.unavailable, {
      details: { service: "buildbase", check },
      cause: error,
    });
  }
  if (response.ok) {
    const parsed = answer.safeParse(await response.json().catch(() => null));
    if (parsed.success) return "accepted";
  } else if (refusedWith(response.status)) return "refused";
  throw new AppError(CORE_ERRORS.unavailable, {
    details: { service: "buildbase", check, status: response.status },
  });
}

function json(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

/** The default test, against the BuildBase server the details name. */
export const testBuildBaseCredentials: BuildBaseCredentialTest = async (credentials, options) => {
  const { serverUrl, orgId, clientId, apiToken } = credentials;
  const refused = new Set<string>();
  if (!apiToken.startsWith(`${orgId}:`) || apiToken.length === orgId.length + 1)
    refused.add("apiToken");
  const [client, token] = await Promise.all([
    ask(
      options.fetch,
      "sign_in_request",
      json(`${serverUrl}/api/v1/auth/request`, {
        orgId,
        clientId,
        redirect: { success: options.returnUrl, error: options.returnUrl },
      }),
      signInRequestAnswer,
      (status) =>
        status >= STATUS_CLIENT_ERROR &&
        status < STATUS_SERVER_ERROR &&
        status !== STATUS_NOT_FOUND,
    ),
    refused.has("apiToken")
      ? Promise.resolve<Verdict>("refused")
      : ask(
          options.fetch,
          "token_exchange",
          json(
            `${serverUrl}/api/v1/auth/service-session`,
            {},
            { authorization: `Bearer ${apiToken}` },
          ),
          serviceSessionAnswer,
          (status) => status === STATUS_UNAUTHORIZED || status === STATUS_FORBIDDEN,
        ),
  ]);
  if (client === "refused") {
    refused.add("orgId");
    refused.add("clientId");
  }
  if (token === "refused") refused.add("apiToken");
  if (refused.size > 0)
    throw new AppError(SETUP_ERRORS.credentialsRefused, {
      details: { fields: [...refused].sort() },
    });
};
