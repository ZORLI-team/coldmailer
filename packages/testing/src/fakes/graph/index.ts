/**
 * `@ce/testing/fakes/graph`: an in-memory Microsoft 365 for mail tests. It
 * answers Microsoft Graph's mail endpoints (the user, messages and their
 * MIME, `sendMail` and the `reply` action, delta queries per folder,
 * subscriptions) and the identity platform's consent and token endpoints,
 * and builds the change and lifecycle notifications Graph POSTs to a
 * webhook. Pass `fake.fetch` as the adapter's fetch: it answers for
 * Microsoft's real hosts, so the adapter keeps its production URLs, and it
 * refuses every other host.
 */
import { Hono } from "hono";
import type { Clock } from "../../clock/index.ts";
import { systemClock } from "../../clock/index.ts";
import { bytesText, readHeaders, textBytes } from "../gmail/headers.ts";
import type { GraphCore, ScriptedFailure } from "./core.ts";
import { FAKE_GRAPH_SCOPES, FAKE_MICROSOFT_CLIENT } from "./fixtures/microsoft.ts";
import { mailRoutes } from "./mail-routes.ts";
import { oauthRoutes } from "./oauth-routes.ts";
import type { GraphFolder, GraphMessage, GraphSubmission, GraphSubscription } from "./state.ts";
import { addAccount, emptyWorld, insertMessage } from "./state.ts";
import {
  changeRequest,
  lifecycleRequest,
  subscriptionRoutes,
  type LifecycleEvent,
} from "./subscriptions.ts";
import type { MicrosoftClient, MicrosoftTokens } from "./tokens.ts";
import { MicrosoftTokenStore } from "./tokens.ts";

export * from "./fixtures/microsoft.ts";
export type { GraphFolder, GraphMessage, GraphSubmission, GraphSubscription } from "./state.ts";
export type { MicrosoftClient, MicrosoftTokens } from "./tokens.ts";
export { LIFECYCLE_EVENTS, type LifecycleEvent } from "./subscriptions.ts";

/** The hosts the fake answers for. */
export const MICROSOFT_HOSTS = Object.freeze(["graph.microsoft.com", "login.microsoftonline.com"]);

export type WebhookFetch = (request: Request) => Promise<Response>;

export interface FakeGraphOptions {
  clock?: Clock;
  /** Where subscription validation requests are sent; without one, every URL validates. */
  webhook?: WebhookFetch;
}

export interface NotificationOptions {
  /** The clientState to send instead of the subscription's own (to forge one). */
  clientState?: string | null;
}

export interface FakeGraph {
  readonly app: Hono;
  /** A fetch answering for Microsoft's hosts in-process; any other host throws. */
  fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** Every request answered, with whether it used https. */
  readonly requests: { method: string; url: string; secure: boolean }[];
  addClient(client?: MicrosoftClient): MicrosoftClient;
  /** `directoryMail`: a typed `mail` attribute on a user with no mailbox (see `GraphAccount`). */
  addAccount(input: { address: string; name?: string; directoryMail?: string }): void;
  /** Tokens for an account, as if its owner had consented (skips the browser). */
  grant(
    address: string,
    options?: { clientId?: string; scopes?: readonly string[] },
  ): MicrosoftTokens;
  /** Delivers a message from outside into the account's inbox, or into Junk Email. */
  deliver(
    address: string,
    raw: string | Uint8Array,
    folder?: "inbox" | "junkemail",
  ): Promise<{ id: string; conversationId: string }>;
  /** Raw messages sent through Graph by this account (or every account), oldest first. */
  submitted(address?: string): string[];
  /** How each message was sent: `sendMail` or the `reply` action. */
  submissions(address: string): readonly GraphSubmission[];
  /** Raw messages of the account's folder, oldest first. */
  folder(address: string, folder: GraphFolder): string[];
  /** The stored message with this Message-ID, if any (the sent copy for our sends). */
  findByMessageId(address: string, messageId: string): GraphMessage | null;
  /** Expires every delta token issued so far: they answer 410 Gone. */
  expireDelta(address: string): void;
  /** The next `times` Graph calls answer this status. */
  failNext(status: ScriptedFailure["status"], times?: number): void;
  revokeGrants(address: string): void;
  expireAccessTokens(address: string): void;
  declineNextConsent(): void;
  /** Sends subscription validation requests to this webhook from now on. */
  useWebhook(webhook: WebhookFetch | null): void;
  /** The account's subscriptions that are neither removed nor expired. */
  subscriptions(address: string): GraphSubscription[];
  /** The change notifications Graph would POST for the account's newest inbox message. */
  changeNotifications(address: string, options?: NotificationOptions): Request[];
  /** The lifecycle notification Graph would POST; `subscriptionRemoved` also removes it. */
  lifecycleNotification(id: string, event: LifecycleEvent, options?: NotificationOptions): Request;
}

export function createFakeGraph(options: FakeGraphOptions = {}): FakeGraph {
  const clock = options.clock ?? systemClock;
  const core: GraphCore = {
    world: emptyWorld(),
    tokens: new MicrosoftTokenStore(clock),
    clock,
    failures: [],
    webhook: options.webhook ?? null,
    declineConsent: false,
  };
  core.tokens.clients.set(FAKE_MICROSOFT_CLIENT.clientId, { ...FAKE_MICROSOFT_CLIENT });
  const requests: FakeGraph["requests"] = [];
  const app = new Hono();
  app.route("/", oauthRoutes(core));
  app.route("/", subscriptionRoutes(core));
  app.route("/", mailRoutes(core));
  app.notFound((c) => c.json({ error: { code: "NotFound", message: "Not in the fake" } }, 404));

  const account = (address: string) => {
    const found = core.world.accounts.get(address.toLowerCase());
    if (!found) throw new Error(`The fake Graph has no account ${address}.`);
    return found;
  };
  const subscription = (id: string) => {
    const found = core.world.subscriptions.get(id);
    if (!found) throw new Error(`The fake Graph has no subscription ${id}.`);
    return found;
  };
  const stateOf = (found: GraphSubscription, given: NotificationOptions) =>
    given.clientState === undefined ? found.clientState : given.clientState;

  return {
    app,
    async fetch(input, init) {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (!MICROSOFT_HOSTS.includes(url.hostname))
        throw new TypeError(
          `fetch failed: ${url.hostname} is not a host the fake Microsoft answers`,
        );
      requests.push({
        method: request.method,
        url: url.toString(),
        secure: url.protocol === "https:",
      });
      return app.fetch(request);
    },
    requests,
    addClient(client = FAKE_MICROSOFT_CLIENT) {
      core.tokens.clients.set(client.clientId, { ...client });
      return client;
    },
    addAccount: ({ address, name, directoryMail }) =>
      void addAccount(core.world, address, name ?? address, directoryMail),
    grant: (address, grantOptions = {}) =>
      core.tokens.grant(
        account(address).address,
        grantOptions.clientId ?? FAKE_MICROSOFT_CLIENT.clientId,
        [...(grantOptions.scopes ?? FAKE_GRAPH_SCOPES)],
      ),
    async deliver(address, raw, folder = "inbox") {
      const bytes = typeof raw === "string" ? textBytes(raw) : raw;
      const message = insertMessage(core.world, account(address), {
        raw: bytes,
        headers: await readHeaders(bytes),
        folder,
        at: clock.now(),
      });
      return { id: message.id, conversationId: message.conversationId };
    },
    submitted: (address) =>
      core.world.submissions
        .filter((entry) => address === undefined || entry.address === address.toLowerCase())
        .map((entry) => bytesText(entry.raw)),
    submissions: (address) =>
      core.world.submissions.filter((entry) => entry.address === address.toLowerCase()),
    folder: (address, folder) =>
      account(address)
        .messages.filter((message) => message.folder === folder)
        .map((message) => bytesText(message.raw)),
    findByMessageId: (address, messageId) =>
      account(address).messages.findLast((message) => message.headers.messageId === messageId) ??
      null,
    expireDelta: (address) => void (account(address).deltaEpoch += 1),
    failNext: (status, times = 1) => void core.failures.push({ status, left: times }),
    revokeGrants: (address) => {
      core.tokens.revokeAddress(address);
    },
    expireAccessTokens: (address) => {
      core.tokens.expireAccess(address);
    },
    declineNextConsent: () => void (core.declineConsent = true),
    useWebhook: (webhook) => void (core.webhook = webhook),
    subscriptions: (address) =>
      [...core.world.subscriptions.values()].filter(
        (found) =>
          found.address === address.toLowerCase() &&
          !found.removed &&
          found.expiresAt > clock.now(),
      ),
    changeNotifications(address, given = {}) {
      const owner = account(address);
      const newest = owner.messages.findLast((message) => message.folder === "inbox");
      return [...core.world.subscriptions.values()]
        .filter((found) => found.address === owner.address && !found.removed)
        .map((found) =>
          changeRequest(found, owner.id, newest?.id ?? "AAMkNone", stateOf(found, given)),
        );
    },
    lifecycleNotification(id, event, given = {}) {
      const found = subscription(id);
      if (event === "subscriptionRemoved") found.removed = true;
      if (event === "reauthorizationRequired") found.reauthorizationRequired = true;
      return lifecycleRequest(found, event, stateOf(found, given));
    },
  };
}
