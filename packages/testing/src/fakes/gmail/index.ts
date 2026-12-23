/**
 * `@ce/testing/fakes/gmail`: an in-memory Google for mail tests. It answers
 * the Gmail API (send, messages, threads, history, watch), Google's OAuth
 * endpoints (consent, code exchange with PKCE, refresh, revoke, userinfo,
 * certificates) and builds signed Pub/Sub push requests. Pass `fake.fetch`
 * as the adapter's fetch: it answers for Google's real hosts, so the adapter
 * keeps its production URLs, and it refuses every other host.
 */
import { Hono } from "hono";
import type { Clock } from "../../clock/index.ts";
import { systemClock, unixSeconds } from "../../clock/index.ts";
import { apiRoutes } from "./api-routes.ts";
import type { GmailCore, ScriptedFailure } from "./core.ts";
import { createGoogleSigner, GOOGLE_ISSUER } from "./google-jwt.ts";
import { bytesText, readHeaders, textBytes } from "./headers.ts";
import {
  FAKE_GMAIL_SCOPES,
  FAKE_GOOGLE_CLIENT,
  FAKE_PUBSUB_SERVICE_ACCOUNT,
  FAKE_PUBSUB_TOKEN_SECONDS,
} from "./fixtures/google.ts";
import { oauthRoutes } from "./oauth-routes.ts";
import type { GmailMessage } from "./state.ts";
import { addAccount, emptyWorld, insertMessage } from "./state.ts";
import type { IssuedTokens, OAuthClient } from "./tokens.ts";
import { TokenStore } from "./tokens.ts";

export type { GmailAccount, GmailMessage, HistoryRecord } from "./state.ts";
export type { IssuedTokens, OAuthClient } from "./tokens.ts";
export { s256 } from "./tokens.ts";
export * from "./fixtures/google.ts";
export { GOOGLE_ISSUER } from "./google-jwt.ts";

/** The hosts the fake answers for. */
export const GOOGLE_HOSTS = Object.freeze([
  "gmail.googleapis.com",
  "oauth2.googleapis.com",
  "accounts.google.com",
  "openidconnect.googleapis.com",
  "www.googleapis.com",
]);
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

export interface FakeGmailOptions {
  clock?: Clock;
}

export interface PushInput {
  address: string;
  /** The push endpoint (the API's Gmail webhook URL). */
  endpoint: string;
  /** The token's audience; Pub/Sub uses the endpoint unless the subscription names another. */
  audience?: string;
  serviceAccount?: string;
  subscription?: string;
}

export interface FakeGmail {
  readonly app: Hono;
  /** A fetch answering for Google's hosts in-process; any other host throws. */
  fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** Every request answered, with whether it used https. */
  readonly requests: { method: string; url: string; secure: boolean }[];
  addClient(client?: OAuthClient): OAuthClient;
  addAccount(input: { address: string; name?: string }): void;
  /** Tokens for an account, as if its owner had consented (skips the browser). */
  grant(address: string, options?: { clientId?: string; scopes?: readonly string[] }): IssuedTokens;
  /** Delivers mail to the account, in the inbox unless `labelIds` says where (spam, a filter's label). */
  deliver(
    address: string,
    raw: string | Uint8Array,
    labelIds?: readonly string[],
  ): Promise<{ id: string; threadId: string }>;
  /** Raw messages sent through the API by this account (or every account), oldest first. */
  submitted(address?: string): string[];
  /** Raw messages of the account carrying a label (`INBOX`, `SENT`), oldest first. */
  labelled(address: string, label: string): string[];
  /** The stored message with this Message-ID, if any. */
  findByMessageId(address: string, messageId: string): GmailMessage | null;
  /** Expires every history id issued so far: `history.list` answers 404 for them (AC-F019-3). */
  expireHistory(address: string): void;
  /** The next `times` Gmail API calls answer this status, with `reason` in the body when given. */
  failNext(status: ScriptedFailure["status"], times?: number, reason?: string): void;
  /** Revokes every grant of the account (invalid_grant from now on). */
  revokeGrants(address: string): void;
  /** Makes the account's access tokens expire now (the API answers 401; refresh works). */
  expireAccessTokens(address: string): void;
  /** The next consent screen is declined. */
  declineNextConsent(): void;
  /** The signed request Pub/Sub would push for the account's current history id (AC-F019-2). */
  pushNotification(input: PushInput): Promise<Request>;
  /** A JWT signed with the fake Google key, for tests that forge bad claims. */
  signGoogleToken(claims: Record<string, unknown>): Promise<string>;
}

export function createFakeGmail(options: FakeGmailOptions = {}): FakeGmail {
  const clock = options.clock ?? systemClock;
  const core: GmailCore = {
    world: emptyWorld(),
    tokens: new TokenStore(clock),
    signer: createGoogleSigner(),
    clock,
    failures: [],
    declineConsent: false,
  };
  core.tokens.clients.set(FAKE_GOOGLE_CLIENT.clientId, { ...FAKE_GOOGLE_CLIENT });
  const requests: FakeGmail["requests"] = [];
  const app = new Hono();
  app.route("/", oauthRoutes(core));
  app.route("/", apiRoutes(core));
  app.notFound((c) => c.json({ error: { code: 404, message: "Not found in the fake" } }, 404));

  const account = (address: string) => {
    const found = core.world.accounts.get(address.toLowerCase());
    if (!found) throw new Error(`The fake Gmail has no account ${address}.`);
    return found;
  };
  let pushes = 0;

  return {
    app,
    async fetch(input, init) {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (!GOOGLE_HOSTS.includes(url.hostname))
        throw new TypeError(`fetch failed: ${url.hostname} is not a host the fake Google answers`);
      requests.push({
        method: request.method,
        url: url.toString(),
        secure: url.protocol === "https:",
      });
      return app.fetch(request);
    },
    requests,
    addClient(client = FAKE_GOOGLE_CLIENT) {
      core.tokens.clients.set(client.clientId, { ...client });
      return client;
    },
    addAccount: ({ address, name }) => void addAccount(core.world, address, name ?? address),
    grant: (address, grantOptions = {}) =>
      core.tokens.grant(
        account(address).address,
        grantOptions.clientId ?? FAKE_GOOGLE_CLIENT.clientId,
        [...(grantOptions.scopes ?? FAKE_GMAIL_SCOPES)],
      ),
    async deliver(address, raw, labelIds = ["INBOX", "UNREAD"]) {
      const bytes = typeof raw === "string" ? textBytes(raw) : raw;
      const headers = await readHeaders(bytes);
      const message = insertMessage(core.world, account(address), {
        raw: bytes,
        headers,
        labelIds: [...labelIds],
        at: clock.now(),
      });
      return { id: message.id, threadId: message.threadId };
    },
    submitted: (address) =>
      core.world.submissions
        .filter((entry) => address === undefined || entry.address === address.toLowerCase())
        .map((entry) => bytesText(entry.raw)),
    labelled: (address, label) =>
      account(address)
        .messages.filter((message) => message.labelIds.has(label))
        .map((message) => bytesText(message.raw)),
    findByMessageId: (address, messageId) =>
      account(address).messages.find((message) => message.headers.messageId === messageId) ?? null,
    expireHistory(address) {
      const target = account(address);
      core.world.nextHistoryId += 1;
      target.historyId = core.world.nextHistoryId;
      target.historyFloor = target.historyId;
    },
    failNext: (status, times = 1, reason) =>
      void core.failures.push({ status, left: times, reason }),
    revokeGrants: (address) => {
      core.tokens.revokeAddress(address);
    },
    expireAccessTokens: (address) => {
      core.tokens.expireAccess(address);
    },
    declineNextConsent: () => void (core.declineConsent = true),
    async pushNotification(input) {
      const target = account(input.address);
      pushes += 1;
      const now = unixSeconds(clock);
      const token = await core.signer.sign({
        iss: GOOGLE_ISSUER,
        aud: input.audience ?? input.endpoint,
        azp: "fake-pubsub",
        email: input.serviceAccount ?? FAKE_PUBSUB_SERVICE_ACCOUNT,
        email_verified: true,
        sub: "fake-pubsub-subject",
        iat: now,
        exp: now + FAKE_PUBSUB_TOKEN_SECONDS,
      });
      const data = { emailAddress: target.address, historyId: target.historyId };
      const publishTime = new Date(clock.now()).toISOString();
      const message = {
        data: btoa(JSON.stringify(data)),
        messageId: String(pushes),
        message_id: String(pushes),
        publishTime,
        publish_time: publishTime,
      };
      return new Request(input.endpoint, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          message,
          subscription: input.subscription ?? "projects/fake-project/subscriptions/gmail-push",
        }),
      });
    },
    signGoogleToken: (claims) => core.signer.sign(claims),
  };
}
