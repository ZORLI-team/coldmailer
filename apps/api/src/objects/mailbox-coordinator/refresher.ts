/**
 * The token refresh call the coordinator makes through a provider's adapter.
 * Provider HTTP APIs are called only from `packages/adapters`
 * (docs/ARCHITECTURE.md), so the coordinator defines the port and the mail
 * adapters register one refresher per provider with
 * `tokenRefreshers.define(provider, refresher)` (CR-040). Until one is
 * registered, a refresh for that provider is `unavailable` and retried.
 *
 * What a refresher answers is an adapter response, parsed with zod before
 * the coordinator acts on it (CL-CODE-04).
 */
import { z } from "zod";
import type { OAUTH_PROVIDERS, STORED_OAUTH_PROVIDERS } from "./state.ts";

export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];
export type StoredOAuthProvider = (typeof STORED_OAUTH_PROVIDERS)[number];

export interface RefreshRequest {
  readonly provider: StoredOAuthProvider;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
  readonly scopes: readonly string[];
}

export const refreshOutcomeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("refreshed"),
    accessToken: z.string().min(1),
    expiresInSeconds: z.number().int().positive(),
    /** A rotated refresh token, when the provider returned one. */
    refreshToken: z.string().min(1).nullable(),
  }),
  /** The refresh token was revoked or expired: the owner must reconnect. */
  z.strictObject({ kind: z.literal("invalid_grant") }),
  /** The provider refused the app's own credentials: the app is Broken. */
  z.strictObject({ kind: z.literal("invalid_client") }),
  /** A 429, a 5xx or a timeout: try again later. */
  z.strictObject({
    kind: z.literal("transient"),
    reason: z.enum(["rate_limited", "server_error", "timeout"]),
  }),
]);
export type RefreshOutcome = z.infer<typeof refreshOutcomeSchema>;

export interface TokenRefresher {
  refresh(request: RefreshRequest): Promise<RefreshOutcome>;
}

export interface TokenRefreshers {
  /** Registers the provider's refresher; answers a function that removes it again. */
  define(provider: OAuthProvider, refresher: TokenRefresher): () => void;
  get(provider: StoredOAuthProvider): TokenRefresher | null;
}

export function createTokenRefreshers(): TokenRefreshers {
  const byProvider = new Map<StoredOAuthProvider, TokenRefresher>();
  return Object.freeze({
    define(provider: OAuthProvider, refresher: TokenRefresher) {
      byProvider.set(provider, refresher);
      return () => {
        if (byProvider.get(provider) === refresher) byProvider.delete(provider);
      };
    },
    get: (provider: StoredOAuthProvider) => byProvider.get(provider) ?? null,
  });
}

/** The refreshers every coordinator uses. The mail adapters add theirs. */
export const tokenRefreshers = createTokenRefreshers();
