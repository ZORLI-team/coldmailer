/**
 * The shapes Microsoft's OAuth calls answer, matching the ports the API
 * defines for them (the mailbox connection's `OAuthConnector`, T-023, and
 * the coordinator's `TokenRefresher`, T-022), which parse them again with
 * zod. Single-tenant provider apps name their tenant; others sign in
 * through `common`.
 */
export type TransientReason = "rate_limited" | "server_error" | "timeout";

export interface MicrosoftAuthorizationInput {
  readonly clientId: string;
  readonly tenantId: string | null;
  readonly redirectUri: string;
  readonly state: string;
  readonly codeChallenge: string;
}

export interface MicrosoftCodeExchangeInput {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly tenantId: string | null;
  readonly redirectUri: string;
  readonly code: string;
  readonly codeVerifier: string;
}

export interface MicrosoftRefreshInput {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly tenantId: string | null;
  readonly refreshToken: string;
}

type Failure =
  | { kind: "invalid_grant" }
  | { kind: "invalid_client" }
  | { kind: "transient"; reason: TransientReason };

export type MicrosoftExchange =
  | {
      kind: "exchanged";
      accessToken: string;
      refreshToken: string;
      expiresInSeconds: number;
      scopes: string[];
      address: string;
      displayName: string | null;
    }
  | Failure;

export type MicrosoftRefresh =
  | {
      kind: "refreshed";
      accessToken: string;
      expiresInSeconds: number;
      refreshToken: string | null;
    }
  | Failure;

/** Microsoft has no endpoint that revokes one refresh token. */
export type MicrosoftRevoke = { kind: "not_supported" };
