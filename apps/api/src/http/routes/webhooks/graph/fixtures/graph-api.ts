/**
 * The Graph webhooks' Workers test harness: the mailboxes harness (T-023:
 * fake clock, random MASTER_KEY, scripted OAuth connect, provisioned
 * workspaces and provider apps), the fake Microsoft 365 from @ce/testing
 * (which validates subscription URLs against the real route), and helpers
 * to connect a Microsoft mailbox, run the keeper and deliver what Graph
 * POSTs. Fake values only; no Microsoft host is reached.
 */
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { createFakeGraph } from "@ce/testing";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { createEventRuntime } from "../../../../../events/runtime.ts";
import {
  call,
  clock,
  connectOAuth,
  member,
  provider,
  providerApp,
  provisionedWorkspace,
} from "../../../../../features/mailboxes/fixtures/mailboxes-api.ts";
import { API_ORIGIN } from "../../../../fixtures/http.ts";
import { keepGraphSubscriptions, SCAN_KEY } from "../keeper.ts";
import { setGraphWebhookOverrides, type GraphWebhookOverrides } from "../overrides.ts";
import { recordOf } from "../store.ts";

export const graph = createFakeGraph({ clock });
export const keeperLogs: string[] = [];
const addresses = new Map<string, string>();

/** Sends a request (as Graph would) to the API. */
export async function deliver(request: Request): Promise<Response> {
  const url = new URL(request.url);
  return call(`${url.pathname}${url.search}`, null, {
    method: request.method,
    headers: Object.fromEntries(request.headers),
    body: await request.text(),
  });
}

let previous: GraphWebhookOverrides | null = null;

/** Hands the routes the fake's fetch and the harness's clock; Graph validates through the route. */
export function useGraphWebhooks(): void {
  beforeAll(() => {
    previous = setGraphWebhookOverrides({ fetch: graph.fetch, now: () => clock.now() });
    graph.useWebhook(deliver);
  });
  afterAll(() => {
    if (previous !== null) setGraphWebhookOverrides(previous);
    graph.useWebhook(null);
  });
}

/** A workspace with a Microsoft 365 mailbox connected through its own app, shared. */
export async function microsoftMailbox() {
  const { workspaceId, archive } = await provisionedWorkspace();
  const app = await providerApp(workspaceId, "microsoft");
  const mailboxId = await connectOAuth(member(workspaceId), app.id, "shared");
  const address = provider.address;
  graph.addAccount({ address });
  addresses.set(mailboxId, address);
  return { workspaceId, mailboxId, address, archive };
}

/** Runs the keeper as the Cron job does, scanning now; the API's address is API_ORIGIN by default. */
export async function keep(options: { apiBase?: string | null; tokens?: boolean } = {}) {
  await env.CACHE.delete(SCAN_KEY);
  return keepGraphSubscriptions(
    createEventRuntime(env, { now: () => clock.now() }),
    createLogger({ correlationId: newId("cor"), sink: (_level, line) => keeperLogs.push(line) }),
    {
      kv: env.CACHE,
      fetch: graph.fetch,
      apiBase: options.apiBase === undefined ? API_ORIGIN : options.apiBase,
      accessToken: ({ mailboxId }) => {
        const address = addresses.get(mailboxId);
        return Promise.resolve(
          address === undefined || options.tokens === false
            ? null
            : graph.grant(address).accessToken,
        );
      },
    },
  );
}

/** The mailbox's live subscription at the fake Graph. */
export function subscriptionOf(address: string) {
  const [subscription, ...rest] = graph.subscriptions(address);
  if (rest.length > 0) throw new Error("more than one live subscription");
  return subscription ?? null;
}

export const recordFor = (mailboxId: Id<"mbx">) => recordOf(env.CACHE, mailboxId);
