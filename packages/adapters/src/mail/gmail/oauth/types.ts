/**
 * The shapes Google's OAuth calls answer, matching the ports the API defines
 * for them (the mailbox connection's `OAuthConnector`, T-023, and the
 * coordinator's `TokenRefresher`, T-022), which parse them again with zod.
 */
export type TransientReason = "rate_limited" | "server_error" | "timeout";

export interface AuthorizationInput {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
  readonly codeChallenge: string;
}

export interface CodeExchangeInput {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly code: string;
  readonly codeVerifier: string;
}

export interface RevokeInput {
  readonly token: string;
}

export interface RefreshInput {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
}

export type GoogleExchange =
  | {
      kind: "exchanged";
      accessToken: string;
      refreshToken: string;
      expiresInSeconds: number;
      scopes: string[];
      address: string;
      displayName: string | null;
    }
  | { kind: "invalid_grant" }
  | { kind: "invalid_client" }
  | { kind: "transient"; reason: TransientReason };

export type GoogleRefresh =
  | {
      kind: "refreshed";
      accessToken: string;
      expiresInSeconds: number;
      refreshToken: string | null;
    }
  | { kind: "invalid_grant" }
  | { kind: "invalid_client" }
  | { kind: "transient"; reason: TransientReason };

export type GoogleRevoke = { kind: "revoked" } | { kind: "failed" };
