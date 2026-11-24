/**
 * The Gmail push route's Workers test harness: the mailboxes harness (T-023:
 * fake clock, random MASTER_KEY, scripted OAuth connect, provisioned
 * workspaces and provider apps), the fake Google from @ce/testing signing
 * pushes as Pub/Sub does and serving its keys to the route, and helpers to
 * turn push on for an app and deliver a push. Fake values only; no Google
 * host is reached.
 */
import type { Id } from "@ce/core/ids";
import { eq, providerApps } from "@ce/db";
import { createFakeGmail, type PushInput } from "@ce/testing";
import { afterAll, beforeAll } from "vitest";
import { call, clock, db } from "../../../../../features/mailboxes/fixtures/mailboxes-api.ts";
import { API_ORIGIN } from "../../../../fixtures/http.ts";
import { gmailPushPath } from "../index.ts";
import { setGmailPushOverrides, type GmailPushOverrides } from "../overrides.ts";

/** In the fake Pub/Sub service account's project, as the setup guide asks. */
export const TOPIC = "projects/fake-project/topics/gmail-push";
export const google = createFakeGmail({ clock });

let previous: GmailPushOverrides | null = null;

/** Hands the route the fake Google's keys and the harness's clock. */
export function useGmailPush(): void {
  beforeAll(() => {
    previous = setGmailPushOverrides({ fetch: google.fetch, now: () => clock.now() });
  });
  afterAll(() => {
    if (previous !== null) setGmailPushOverrides(previous);
  });
}

/** Turns push on for the app, as an admin does by giving it a Pub/Sub topic. */
export async function turnPushOn(account: Id<"ws"> | null, providerAppId: Id<"app">) {
  const database = db();
  const scope = account === null ? database.forInstance() : database.forWorkspace(account);
  await database.batch([
    scope.update(providerApps, { pubsubTopic: TOPIC }, eq(providerApps.id, providerAppId)),
  ]);
}

export function endpointOf(account: Id<"ws"> | null, providerAppId: Id<"app">): string {
  return `${API_ORIGIN}${gmailPushPath(account, providerAppId)}`;
}

/** Sends a push request (as Pub/Sub would) to the route. */
export async function deliver(request: Request): Promise<Response> {
  const url = new URL(request.url);
  return call(url.pathname, null, {
    method: "POST",
    headers: Object.fromEntries(request.headers),
    body: await request.text(),
  });
}

/** The push the fake Pub/Sub sends for the address to the app's endpoint. */
export async function pushFor(
  address: string,
  account: Id<"ws"> | null,
  providerAppId: Id<"app">,
  input: Partial<PushInput> = {},
): Promise<Request> {
  google.addAccount({ address });
  return google.pushNotification({
    address,
    endpoint: endpointOf(account, providerAppId),
    ...input,
  });
}

export const clockNow = (): number => clock.now();
