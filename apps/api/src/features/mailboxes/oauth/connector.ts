/**
 * The OAuth calls a mailbox connection makes through a provider's adapter:
 * the address to send the person to, the code exchange (which also reads the
 * account's address) and token revocation. Provider HTTP APIs are called only
 * from `packages/adapters` (docs/ARCHITECTURE.md), so this feature defines
 * the port and the mail adapters register one connector per provider with
 * `oauthConnectors.define(provider, connector)`: Google's with the Gmail
 * adapter (T-025), Microsoft's with the Microsoft 365 adapter (T-056), next
 * to their token refreshers (CR-040). Until one is registered, connecting
 * through that provider answers 503 `mailbox.provider_unavailable`.
 *
 * What a connector answers is an adapter response, parsed with zod before
 * it is used (CL-CODE-04).
 */
import { z } from "zod";
import type { OAuthProvider } from "../../../objects/mailbox-coordinator/refresher.ts";

export interface AuthorizationRequest {
  readonly clientId: string;
  /** Microsoft single-tenant apps name their tenant; null otherwise. */
  readonly tenantId: string | null;
  readonly redirectUri: string;
  /** The one-time state the callback must bring back. */
  readonly state: string;
  /** PKCE: base64url SHA-256 of the verifier (method S256). */
  readonly codeChallenge: string;
}

export interface CodeExchangeRequest {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly tenantId: string | null;
  readonly redirectUri: string;
  readonly code: string;
  readonly codeVerifier: string;
}

export interface RevokeRequest {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly tenantId: string | null;
  /** The refresh token, else the access token. */
  readonly token: string;
}

export const authorizationUrlSchema = z.url({ protocol: /^https$/ });

export const exchangeOutcomeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("exchanged"),
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1),
    expiresInSeconds: z.number().int().positive(),
    scopes: z.array(z.string().min(1)),
    /** The signed-in account's address, as the provider reports it. */
    address: z.email(),
    displayName: z.string().min(1).nullable(),
  }),
  /** The code expired or was used: the person must sign in again. */
  z.strictObject({ kind: z.literal("invalid_grant") }),
  /** The provider refused the app's own credentials. */
  z.strictObject({ kind: z.literal("invalid_client") }),
  /** A 429, a 5xx or a timeout. */
  z.strictObject({
    kind: z.literal("transient"),
    reason: z.enum(["rate_limited", "server_error", "timeout"]),
  }),
]);
export type ExchangeOutcome = z.infer<typeof exchangeOutcomeSchema>;

export const revokeOutcomeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("revoked") }),
  /** The provider has no revocation endpoint for this token. */
  z.strictObject({ kind: z.literal("not_supported") }),
  z.strictObject({ kind: z.literal("failed") }),
]);
export type RevokeOutcome = z.infer<typeof revokeOutcomeSchema>;

export interface OAuthConnector {
  authorizationUrl(request: AuthorizationRequest): string;
  exchangeCode(request: CodeExchangeRequest): Promise<ExchangeOutcome>;
  revoke(request: RevokeRequest): Promise<RevokeOutcome>;
}

export interface OAuthConnectors {
  /** Registers the provider's connector; answers a function that removes it again. */
  define(provider: OAuthProvider, connector: OAuthConnector): () => void;
  get(provider: OAuthProvider): OAuthConnector | null;
}

export function createOAuthConnectors(): OAuthConnectors {
  const byProvider = new Map<OAuthProvider, OAuthConnector>();
  return Object.freeze({
    define(provider: OAuthProvider, connector: OAuthConnector) {
      byProvider.set(provider, connector);
      return () => {
        if (byProvider.get(provider) === connector) byProvider.delete(provider);
      };
    },
    get: (provider: OAuthProvider) => byProvider.get(provider) ?? null,
  });
}

/** The connectors every mailbox connection uses. The mail adapters add theirs. */
export const oauthConnectors = createOAuthConnectors();
