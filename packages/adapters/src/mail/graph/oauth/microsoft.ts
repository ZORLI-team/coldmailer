/**
 * Microsoft's OAuth for Microsoft 365 mailboxes (identity platform v2.0):
 * the consent address (PKCE S256, the Graph mail scopes and
 * `offline_access`, so a refresh token comes back), the code exchange,
 * which also reads the signed-in account's address and name from Graph's
 * `/me`, and the token refresh the mailbox coordinator makes (Microsoft
 * rotates refresh tokens, so the new one is answered). A single-tenant
 * provider app signs in through its own tenant, others through `common`.
 * Microsoft has no endpoint that revokes one refresh token, so `revoke`
 * answers `not_supported`. Microsoft's errors map onto the outcomes the API
 * acts on: `invalid_grant` (sign in again), `invalid_client` and
 * `unauthorized_client` (the provider app is Broken), 429 and 5xx
 * (transient), and a network failure (a timeout).
 */
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { MAIL_ERRORS } from "../../contract/errors.ts";
import { GRAPH_ROOT } from "../api.ts";
import { GRAPH_SCOPES } from "../manifest.ts";
import type {
  MicrosoftAuthorizationInput,
  MicrosoftCodeExchangeInput,
  MicrosoftExchange,
  MicrosoftRefresh,
  MicrosoftRefreshInput,
  MicrosoftRevoke,
  TransientReason,
} from "./types.ts";

export const MICROSOFT_LOGIN = "https://login.microsoftonline.com";
const COMMON_TENANT = "common";
const TENANT = /^[A-Za-z0-9.-]+$/;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.coerce.number().int().positive(),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});
const errorSchema = z.object({ error: z.string() });
const meSchema = z.object({
  userPrincipalName: z.string().min(1),
  proxyAddresses: z.array(z.string()).nullable().optional(),
  displayName: z.string().nullable().optional(),
});
const addressSchema = z.email();

type TokenAnswer =
  | { kind: "tokens"; tokens: z.infer<typeof tokenSchema> }
  | { kind: "invalid_grant" }
  | { kind: "invalid_client" }
  | { kind: "transient"; reason: TransientReason };

export interface MicrosoftOAuth {
  readonly connector: {
    authorizationUrl(request: MicrosoftAuthorizationInput): string;
    exchangeCode(request: MicrosoftCodeExchangeInput): Promise<MicrosoftExchange>;
    revoke(): Promise<MicrosoftRevoke>;
  };
  readonly refresher: { refresh(request: MicrosoftRefreshInput): Promise<MicrosoftRefresh> };
}

/** The tenant's endpoint base; a tenant that is not a plain id or domain is refused. */
function endpoint(tenantId: string | null, path: "authorize" | "token"): string {
  const tenant = tenantId ?? COMMON_TENANT;
  if (!TENANT.test(tenant))
    throw new AppError(MAIL_ERRORS.rejected, { details: { reason: "tenant" } });
  return `${MICROSOFT_LOGIN}/${tenant}/oauth2/v2.0/${path}`;
}

async function postToken(
  fetcher: typeof fetch,
  tenantId: string | null,
  form: Record<string, string>,
): Promise<TokenAnswer> {
  let response: Response;
  try {
    response = await fetcher(endpoint(tenantId, "token"), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...form, scope: GRAPH_SCOPES.join(" ") }).toString(),
    });
  } catch {
    return { kind: "transient", reason: "timeout" };
  }
  if (response.status === HTTP_TOO_MANY) return { kind: "transient", reason: "rate_limited" };
  if (response.status >= HTTP_SERVER_ERROR) return { kind: "transient", reason: "server_error" };
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const tokens = tokenSchema.safeParse(json);
    if (tokens.success) return { kind: "tokens", tokens: tokens.data };
    throw new AppError(MAIL_ERRORS.badResponse, { details: { source: "microsoft token" } });
  }
  const error = errorSchema.safeParse(json);
  const code = error.success ? error.data.error : null;
  if (code === "invalid_grant") return { kind: "invalid_grant" };
  if (code === "invalid_client" || code === "unauthorized_client")
    return { kind: "invalid_client" };
  throw new AppError(MAIL_ERRORS.rejected, {
    details: { source: "microsoft token", status: response.status, error: code },
  });
}

/**
 * The mailbox's own address: the primary `SMTP:` proxy address, which
 * Exchange allows only on a domain the tenant verified, else the sign-in
 * name (also on a verified domain, or the personal account's own). The
 * `mail` attribute is never trusted (CR-139): a tenant admin can type any
 * address into it for a user with no mailbox.
 */
function addressOf(profile: z.infer<typeof meSchema>): string {
  const primary = profile.proxyAddresses?.find((entry) => entry.startsWith("SMTP:"));
  return primary === undefined ? profile.userPrincipalName : primary.slice("SMTP:".length);
}

/** The signed-in account's address and name, from Graph's `/me`. */
async function me(fetcher: typeof fetch, accessToken: string) {
  let response: Response;
  try {
    response = await fetcher(
      `${GRAPH_ROOT}/me?$select=userPrincipalName,proxyAddresses,displayName`,
      {
        headers: { authorization: `Bearer ${accessToken}` },
      },
    );
  } catch (error) {
    throw new AppError(MAIL_ERRORS.unavailable, { details: { source: "graph me" }, cause: error });
  }
  const profile = meSchema.safeParse(await response.json().catch(() => null));
  const address = addressSchema.safeParse(profile.success ? addressOf(profile.data) : null);
  if (!response.ok || !profile.success || !address.success)
    throw new AppError(MAIL_ERRORS.badResponse, { details: { source: "graph me" } });
  return { address: address.data.toLowerCase(), displayName: profile.data.displayName ?? null };
}

/** Microsoft's OAuth calls over `fetcher`: Workers' fetch, or a fake's in tests. */
export function microsoftOAuth(fetcher: typeof fetch): MicrosoftOAuth {
  return {
    connector: {
      authorizationUrl(request) {
        const url = new URL(endpoint(request.tenantId, "authorize"));
        url.search = new URLSearchParams({
          client_id: request.clientId,
          response_type: "code",
          redirect_uri: request.redirectUri,
          response_mode: "query",
          scope: GRAPH_SCOPES.join(" "),
          state: request.state,
          code_challenge: request.codeChallenge,
          code_challenge_method: "S256",
          prompt: "select_account",
        }).toString();
        return url.toString();
      },
      async exchangeCode(request) {
        const answer = await postToken(fetcher, request.tenantId, {
          grant_type: "authorization_code",
          code: request.code,
          code_verifier: request.codeVerifier,
          client_id: request.clientId,
          client_secret: request.clientSecret,
          redirect_uri: request.redirectUri,
        });
        if (answer.kind !== "tokens") return answer;
        const { tokens } = answer;
        // offline_access is asked for, so Microsoft sends a refresh token; without one the mailbox could not stay connected.
        if (tokens.refresh_token === undefined)
          throw new AppError(MAIL_ERRORS.badResponse, { details: { source: "microsoft token" } });
        const account = await me(fetcher, tokens.access_token);
        return {
          kind: "exchanged",
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiresInSeconds: tokens.expires_in,
          scopes: (tokens.scope ?? "").split(/\s+/).filter(Boolean),
          address: account.address,
          displayName: account.displayName,
        };
      },
      revoke: () => Promise.resolve({ kind: "not_supported" }),
    },
    refresher: {
      async refresh(request) {
        const answer = await postToken(fetcher, request.tenantId, {
          grant_type: "refresh_token",
          refresh_token: request.refreshToken,
          client_id: request.clientId,
          client_secret: request.clientSecret,
        });
        if (answer.kind !== "tokens") return answer;
        return {
          kind: "refreshed",
          accessToken: answer.tokens.access_token,
          expiresInSeconds: answer.tokens.expires_in,
          refreshToken: answer.tokens.refresh_token ?? null,
        };
      },
    },
  };
}
