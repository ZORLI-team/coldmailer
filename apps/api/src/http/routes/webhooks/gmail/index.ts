/**
 * Gmail's push webhook (F-019): `POST /v1/webhooks/gmail/{account}/{providerAppId}`.
 * Registered in `src/http/routes/index.ts`. `gmailPushPath` is the path a
 * Google provider app's Pub/Sub push subscription delivers to.
 */
import type { Id } from "@ce/core/ids";
import type { ApiRoute } from "../../../registry.ts";
import { receiveGmailPushRoute } from "./receive.ts";

export { setGmailPushOverrides, type GmailPushOverrides } from "./overrides.ts";
export { GMAIL_PUSH_ACTOR } from "./receive-push.ts";

export const GMAIL_PUSH_PREFIX = "/v1/webhooks/gmail";

/** Where the Pub/Sub subscription of a workspace's app (or, for null, the instance's) pushes. */
export function gmailPushPath(account: Id<"ws"> | null, providerAppId: Id<"app">): string {
  return `${GMAIL_PUSH_PREFIX}/${account ?? "instance"}/${providerAppId}`;
}

export const gmailWebhookRoutes: readonly ApiRoute[] = [receiveGmailPushRoute];
