/**
 * Scripted stand-ins for the provider's OAuth endpoints and the SMTP and IMAP
 * servers: they record what they were asked and answer what a test queued
 * (by default: a granted sign-in, a revoked token, a passing server test).
 * No outside host is called. Fake values only.
 */
import type {
  AuthorizationRequest,
  CodeExchangeRequest,
  ExchangeOutcome,
  OAuthConnector,
  RevokeRequest,
} from "../oauth/connector.ts";
import type {
  AddressProofRequest,
  AddressProofOutcome,
  CredentialTestRequest,
  MailServerTester,
} from "../smtp/tester.ts";

const TOKEN_LIFETIME_S = 3600;
const SCOPES = ["https://mail.example.test/send", "https://mail.example.test/read"];

/** A granted sign-in for `address` with fresh fake tokens. */
export function exchanged(address: string, overrides: Partial<ExchangeOutcome> = {}): unknown {
  return {
    kind: "exchanged",
    accessToken: `fake-access-${crypto.randomUUID()}`,
    refreshToken: `fake-refresh-${crypto.randomUUID()}`,
    expiresInSeconds: TOKEN_LIFETIME_S,
    scopes: SCOPES,
    address,
    displayName: "Sam Rivera",
    ...overrides,
  };
}

export const provider = {
  authorizations: [] as AuthorizationRequest[],
  exchanges: [] as CodeExchangeRequest[],
  revokes: [] as RevokeRequest[],
  /** What the next code exchanges answer; an Error is thrown. */
  answers: [] as unknown[],
  revokeAnswer: { kind: "revoked" } as unknown,
  /** The address the default answer signs in as. */
  address: "sam@trybrightside.example",
  reset() {
    this.authorizations.length = 0;
    this.exchanges.length = 0;
    this.revokes.length = 0;
    this.answers.length = 0;
    this.revokeAnswer = { kind: "revoked" };
    this.address = `sam.${crypto.randomUUID().slice(0, 8)}@trybrightside.example`;
  },
};

export function scriptedConnector(): OAuthConnector {
  return {
    requiredScopes: SCOPES,
    authorizationUrl(request) {
      provider.authorizations.push(request);
      const query = new URLSearchParams({
        client_id: request.clientId,
        redirect_uri: request.redirectUri,
        state: request.state,
        code_challenge: request.codeChallenge,
        code_challenge_method: "S256",
      });
      return `https://accounts.example.test/authorize?${query.toString()}`;
    },
    exchangeCode(request) {
      provider.exchanges.push(request);
      const answer = provider.answers.shift() ?? exchanged(provider.address);
      if (answer instanceof Error) return Promise.reject(answer);
      return Promise.resolve(answer as ExchangeOutcome);
    },
    revoke(request) {
      provider.revokes.push(request);
      const answer = provider.revokeAnswer;
      if (answer instanceof Error) return Promise.reject(answer);
      return Promise.resolve(answer as { kind: "revoked" });
    },
  };
}

export const tester = {
  requests: [] as CredentialTestRequest[],
  answer: { kind: "ok" } as unknown,
  /** Check emails asked for (hosted mode, CR-139), and what proving answers. */
  proofs: [] as AddressProofRequest[],
  proofAnswer: { kind: "found" } as unknown,
  reset() {
    this.requests.length = 0;
    this.answer = { kind: "ok" };
    this.proofs.length = 0;
    this.proofAnswer = { kind: "found" };
  },
};

export function scriptedTester(): MailServerTester {
  return {
    test(request) {
      tester.requests.push(request);
      return Promise.resolve(tester.answer as { kind: "ok" });
    },
    prove(request) {
      tester.proofs.push(request);
      return Promise.resolve(tester.proofAnswer as AddressProofOutcome);
    },
  };
}
