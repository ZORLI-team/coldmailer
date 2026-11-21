/**
 * The mailbox's Graph change notification subscription (F-044): created on
 * new inbox messages with a notification and a lifecycle URL and a secret
 * clientState, renewed (PATCH) every GRAPH_SUBSCRIPTION_RENEW_HOURS,
 * reauthorized when Graph asks, and deleted. A subscription Graph no longer
 * knows answers null (renew) or false (reauthorize), so the caller makes a
 * new one.
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../contract/errors.ts";
import type { GraphApi } from "./api.ts";
import { doneSchema, emptySchema, subscriptionSchema } from "./schemas.ts";

/** New messages in the inbox: replies land there. */
export const GRAPH_SUBSCRIPTION_RESOURCE = "me/mailFolders('inbox')/messages";

export interface SubscriptionRequest {
  readonly notificationUrl: string;
  readonly lifecycleNotificationUrl: string;
  /** Sent back with every notification; kept only as a hash by the caller. */
  readonly clientState: string;
  /** Milliseconds since the epoch. */
  readonly expiresAt: number;
}

export interface GraphSubscriptionInfo {
  readonly id: string;
  readonly expiresAt: number;
}

const infoOf = (answer: { id: string; expirationDateTime: string }): GraphSubscriptionInfo => ({
  id: answer.id,
  expiresAt: Date.parse(answer.expirationDateTime),
});

const pathOf = (id: string) => `/subscriptions/${encodeURIComponent(id)}`;

export async function subscribe(
  api: GraphApi,
  request: SubscriptionRequest,
): Promise<GraphSubscriptionInfo> {
  const answer = await api.json(
    {
      method: "POST",
      url: "/subscriptions",
      body: {
        changeType: "created",
        notificationUrl: request.notificationUrl,
        lifecycleNotificationUrl: request.lifecycleNotificationUrl,
        resource: GRAPH_SUBSCRIPTION_RESOURCE,
        expirationDateTime: new Date(request.expiresAt).toISOString(),
        clientState: request.clientState,
      },
    },
    subscriptionSchema,
  );
  if (answer === null)
    throw new AppError(MAIL_ERRORS.badResponse, { details: { path: "/subscriptions" } });
  return infoOf(answer);
}

export async function renewSubscription(
  api: GraphApi,
  id: string,
  expiresAt: number,
): Promise<GraphSubscriptionInfo | null> {
  const answer = await api.json(
    {
      method: "PATCH",
      url: pathOf(id),
      body: { expirationDateTime: new Date(expiresAt).toISOString() },
    },
    subscriptionSchema,
  );
  return answer === null ? null : infoOf(answer);
}

export async function reauthorizeSubscription(api: GraphApi, id: string): Promise<boolean> {
  const answer = await api.json({ method: "POST", url: `${pathOf(id)}/reauthorize` }, doneSchema);
  return answer === true;
}

export async function removeSubscription(api: GraphApi, id: string): Promise<void> {
  await api.json({ method: "DELETE", url: pathOf(id) }, emptySchema);
}
