/**
 * The fake Google's OAuth state: clients, one-time codes with their PKCE
 * challenge, refresh tokens and access tokens. Every value is random and
 * fake; it opens only this in-memory fake.
 */
import type { Clock } from "../../clock/index.ts";
import { MS_PER_SECOND } from "../../clock/index.ts";
import { toBase64Url, textBytes } from "./headers.ts";

import { FAKE_GOOGLE_ACCESS_TOKEN_SECONDS, FAKE_GOOGLE_CODE_SECONDS } from "./fixtures/google.ts";

/** Scopes that allow reading mail, and those that allow sending it. */
const READ_SCOPES = [
  "https://mail.google.com/",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.readonly",
];
const SEND_SCOPES = [
  "https://mail.google.com/",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
];
export type ScopeNeed = "read" | "send";

export interface OAuthClient {
  clientId: string;
  clientSecret: string;
}

interface Code {
  clientId: string;
  address: string;
  scopes: string[];
  redirectUri: string;
  challenge: string;
  expiresAt: number;
}

export interface Grant {
  address: string;
  clientId: string;
  scopes: string[];
  refreshToken: string;
  revoked: boolean;
}

interface AccessToken {
  grant: Grant;
  expiresAt: number;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  scopes: string[];
}

function randomToken(prefix: string): string {
  return `${prefix}${toBase64Url(crypto.getRandomValues(new Uint8Array(24)))}`;
}

export async function s256(verifier: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", textBytes(verifier))));
}

export class TokenStore {
  readonly clients = new Map<string, OAuthClient>();
  readonly #codes = new Map<string, Code>();
  readonly #refresh = new Map<string, Grant>();
  readonly #access = new Map<string, AccessToken>();
  readonly #clock: Clock;

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  issueCode(input: Omit<Code, "expiresAt">): string {
    const code = randomToken("4/fake-code-");
    this.#codes.set(code, {
      ...input,
      expiresAt: this.#clock.now() + FAKE_GOOGLE_CODE_SECONDS * MS_PER_SECOND,
    });
    return code;
  }

  /** Takes a code once; null when it is unknown, used, expired or bound elsewhere. */
  async takeCode(
    code: string,
    clientId: string,
    redirectUri: string,
    verifier: string,
  ): Promise<Code | null> {
    const entry = this.#codes.get(code);
    this.#codes.delete(code);
    if (!entry || entry.expiresAt < this.#clock.now()) return null;
    if (entry.clientId !== clientId || entry.redirectUri !== redirectUri) return null;
    return entry.challenge === (await s256(verifier)) ? entry : null;
  }

  grant(address: string, clientId: string, scopes: string[]): IssuedTokens {
    const grant: Grant = {
      address: address.toLowerCase(),
      clientId,
      scopes,
      refreshToken: randomToken("1//fake-refresh-"),
      revoked: false,
    };
    this.#refresh.set(grant.refreshToken, grant);
    return { ...this.accessFor(grant), refreshToken: grant.refreshToken };
  }

  accessFor(grant: Grant): Omit<IssuedTokens, "refreshToken"> {
    const accessToken = randomToken("ya29.fake-");
    const ms = FAKE_GOOGLE_ACCESS_TOKEN_SECONDS * MS_PER_SECOND;
    this.#access.set(accessToken, { grant, expiresAt: this.#clock.now() + ms });
    return {
      accessToken,
      expiresInSeconds: FAKE_GOOGLE_ACCESS_TOKEN_SECONDS,
      scopes: grant.scopes,
    };
  }

  refreshGrant(refreshToken: string): Grant | null {
    const grant = this.#refresh.get(refreshToken);
    return grant && !grant.revoked ? grant : null;
  }

  /** The live grant behind an access token, or null (unknown, expired, revoked). */
  accessGrant(accessToken: string): Grant | null {
    const entry = this.#access.get(accessToken);
    if (!entry || entry.grant.revoked || entry.expiresAt <= this.#clock.now()) return null;
    return entry.grant;
  }

  /** Revokes the grant behind a refresh or access token; false when the token is unknown. */
  revoke(token: string): boolean {
    const grant = this.#refresh.get(token) ?? this.#access.get(token)?.grant;
    if (!grant) return false;
    grant.revoked = true;
    return true;
  }

  /** Revokes every grant of an address, as a password change or the person's own revocation does. */
  revokeAddress(address: string): void {
    for (const grant of this.#refresh.values())
      if (grant.address === address.toLowerCase()) grant.revoked = true;
  }

  /** Makes every access token of an address expire now; refresh tokens keep working. */
  expireAccess(address: string): void {
    for (const entry of this.#access.values())
      if (entry.grant.address === address.toLowerCase()) entry.expiresAt = this.#clock.now();
  }
}

export function allows(scopes: readonly string[], need: ScopeNeed): boolean {
  const accepted = need === "read" ? READ_SCOPES : SEND_SCOPES;
  return scopes.some((scope) => accepted.includes(scope));
}
