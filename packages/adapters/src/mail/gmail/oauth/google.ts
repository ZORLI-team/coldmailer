/**
 * Google's OAuth for Gmail mailboxes: the consent address (PKCE S256,
 * offline access, consent asked each time so Google issues a refresh token),
 * the code exchange, which also reads the signed-in account's address and
 * name, revocation, and the token refresh the mailbox coordinator makes
 * (docs/REFERENCE.md, Token lifecycle). The API registers `connector` with
 * its mailbox connection (T-023's `oauthConnectors`) and `refresher` with
 * the coordinator (T-022's `tokenRefreshers`).
 */
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { MAIL_ERRORS } from "../../contract/errors.ts";
import { GMAIL_MAIL_SCOPES, GMAIL_SCOPES } from "../manifest.ts";
import { postTokenForm } from "./token-endpoint.ts";
import type {
  AuthorizationInput,
  CodeExchangeInput,
  GoogleExchange,
  GoogleRefresh,
  GoogleRevoke,
  RefreshInput,
  RevokeInput,
} from "./types.ts";

export const GOOGLE_AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

const userinfoSchema = z.object({
  email: z.email(),
  email_verified: z.boolean().optional(),
  name: z.string().min(1).optional(),
});

export interface GoogleOAuth {
  readonly connector: {
    readonly requiredScopes: readonly string[];
    authorizationUrl(request: AuthorizationInput): string;
    exchangeCode(request: CodeExchangeInput): Promise<GoogleExchange>;
    revoke(request: RevokeInput): Promise<GoogleRevoke>;
  };
  readonly refresher: { refresh(request: RefreshInput): Promise<GoogleRefresh> };
}

async function userinfo(fetcher: typeof fetch, accessToken: string) {
  let response: Response;
  try {
    response = await fetcher(GOOGLE_USERINFO_URL, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
  } catch (error) {
    throw new AppError(MAIL_ERRORS.unavailable, {
      details: { source: "google userinfo" },
      cause: error,
    });
  }
  const info = userinfoSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !info.success || info.data.email_verified === false)
    throw new AppError(MAIL_ERRORS.badResponse, { details: { source: "google userinfo" } });
  return info.data;
}

/** Google's OAuth calls over `fetcher`: Workers' fetch, or a fake's in tests. */
export function googleOAuth(fetcher: typeof fetch): GoogleOAuth {
  return {
    connector: {
      requiredScopes: GMAIL_MAIL_SCOPES,
      authorizationUrl(request) {
        const url = new URL(GOOGLE_AUTHORIZATION_URL);
        url.search = new URLSearchParams({
          client_id: request.clientId,
          redirect_uri: request.redirectUri,
          response_type: "code",
          scope: GMAIL_SCOPES.join(" "),
          state: request.state,
          code_challenge: request.codeChallenge,
          code_challenge_method: "S256",
          access_type: "offline",
          prompt: "consent",
          include_granted_scopes: "true",
        }).toString();
        return url.toString();
      },
      async exchangeCode(request) {
        const answer = await postTokenForm(fetcher, {
          grant_type: "authorization_code",
          code: request.code,
          code_verifier: request.codeVerifier,
          client_id: request.clientId,
          client_secret: request.clientSecret,
          redirect_uri: request.redirectUri,
        });
        if (answer.kind !== "tokens") return answer;
        const { tokens } = answer;
        // Without a refresh token the mailbox could not stay connected; consent is asked each time, so Google sends one.
        if (tokens.refresh_token === undefined)
          throw new AppError(MAIL_ERRORS.badResponse, { details: { source: "google token" } });
        const account = await userinfo(fetcher, tokens.access_token);
        return {
          kind: "exchanged",
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiresInSeconds: tokens.expires_in,
          scopes: (tokens.scope ?? "").split(/\s+/).filter(Boolean),
          address: account.email,
          displayName: account.name ?? null,
        };
      },
      async revoke(request) {
        try {
          const response = await fetcher(GOOGLE_REVOKE_URL, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ token: request.token }).toString(),
          });
          await response.body?.cancel();
          return response.ok ? { kind: "revoked" } : { kind: "failed" };
        } catch {
          return { kind: "failed" };
        }
      },
    },
    refresher: {
      async refresh(request) {
        const answer = await postTokenForm(fetcher, {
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
