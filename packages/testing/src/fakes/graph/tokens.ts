/**
 * The fake Microsoft identity platform's state: app registrations, one-time
 * codes with their PKCE challenge, refresh tokens (rotated on every use, as
 * Microsoft does) and access tokens. Every value is random and fake.
 */
import type { Clock } from "../../clock/index.ts";
import { MS_PER_SECOND } from "../../clock/index.ts";
import { toBase64Url } from "../gmail/headers.ts";
import { s256 } from "../gmail/tokens.ts";
import {
  FAKE_MICROSOFT_ACCESS_TOKEN_SECONDS,
  FAKE_MICROSOFT_CODE_SECONDS,
} from "./fixtures/microsoft.ts";

export interface MicrosoftClient {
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

interface Grant {
  address: string;
  clientId: string;
  scopes: string[];
  revoked: boolean;
}

export interface MicrosoftTokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  scopes: string[];
}

function randomToken(prefix: string): string {
  return `${prefix}${toBase64Url(crypto.getRandomValues(new Uint8Array(24)))}`;
}

export class MicrosoftTokenStore {
  readonly clients = new Map<string, MicrosoftClient>();
  readonly #codes = new Map<string, Code>();
  readonly #refresh = new Map<string, Grant>();
  readonly #access = new Map<string, { grant: Grant; expiresAt: number }>();
  readonly #clock: Clock;

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  issueCode(input: Omit<Code, "expiresAt">): string {
    const code = randomToken("0.fake-code-");
    const ms = FAKE_MICROSOFT_CODE_SECONDS * MS_PER_SECOND;
    this.#codes.set(code, { ...input, expiresAt: this.#clock.now() + ms });
    return code;
  }

  /** Takes a code once; null when it is unknown, used, expired or bound elsewhere. */
  async takeCode(code: string, clientId: string, redirectUri: string, verifier: string) {
    const entry = this.#codes.get(code);
    this.#codes.delete(code);
    if (!entry || entry.expiresAt < this.#clock.now()) return null;
    if (entry.clientId !== clientId || entry.redirectUri !== redirectUri) return null;
    return entry.challenge === (await s256(verifier)) ? entry : null;
  }

  grant(address: string, clientId: string, scopes: string[]): MicrosoftTokens {
    return this.#issue({ address: address.toLowerCase(), clientId, scopes, revoked: false });
  }

  #issue(grant: Grant): MicrosoftTokens {
    const refreshToken = randomToken("M.fake-refresh-");
    this.#refresh.set(refreshToken, grant);
    const accessToken = randomToken("eyJ0eXAi.fake-");
    const ms = FAKE_MICROSOFT_ACCESS_TOKEN_SECONDS * MS_PER_SECOND;
    this.#access.set(accessToken, { grant, expiresAt: this.#clock.now() + ms });
    return {
      accessToken,
      refreshToken,
      expiresInSeconds: FAKE_MICROSOFT_ACCESS_TOKEN_SECONDS,
      scopes: grant.scopes,
    };
  }

  /** Uses a refresh token: answers new tokens (the old refresh token stops working), or null. */
  refresh(refreshToken: string, clientId: string): MicrosoftTokens | null {
    const grant = this.#refresh.get(refreshToken);
    if (!grant || grant.revoked || grant.clientId !== clientId) return null;
    this.#refresh.delete(refreshToken);
    return this.#issue(grant);
  }

  /** The address behind a live access token, or null (unknown, expired, revoked). */
  addressOf(accessToken: string): string | null {
    const entry = this.#access.get(accessToken);
    if (!entry || entry.grant.revoked || entry.expiresAt <= this.#clock.now()) return null;
    return entry.grant.address;
  }

  /** Revokes every grant of an address, as an admin revoking sessions does. */
  revokeAddress(address: string): void {
    for (const { grant } of this.#access.values())
      if (grant.address === address.toLowerCase()) grant.revoked = true;
    for (const grant of this.#refresh.values())
      if (grant.address === address.toLowerCase()) grant.revoked = true;
  }

  /** Makes every access token of an address expire now; refresh tokens keep working. */
  expireAccess(address: string): void {
    for (const entry of this.#access.values())
      if (entry.grant.address === address.toLowerCase()) entry.expiresAt = this.#clock.now();
  }
}
