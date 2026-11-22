/**
 * Graph change notification subscriptions, faked: create (which validates
 * the notification and lifecycle URLs as Graph does, by POSTing a
 * `validationToken` that must come back as plain text), read, renew
 * (PATCH), reauthorize and delete, with Outlook's longest lifetime enforced.
 * The builders make the requests Graph would POST to the webhooks: change
 * notifications and the lifecycle events `reauthorizationRequired`,
 * `subscriptionRemoved` and `missed`, each carrying the clientState.
 */
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { toBase64Url } from "../gmail/headers.ts";
import { accountOf, graphError, type GraphCore } from "./core.ts";
import {
  FAKE_GRAPH_SUBSCRIPTION_MAX_MINUTES,
  FAKE_MICROSOFT_TENANT,
} from "./fixtures/microsoft.ts";
import type { GraphSubscription } from "./state.ts";

const MS_PER_MINUTE = 60_000;
export const LIFECYCLE_EVENTS = Object.freeze([
  "reauthorizationRequired",
  "subscriptionRemoved",
  "missed",
] as const);
export type LifecycleEvent = (typeof LIFECYCLE_EVENTS)[number];

const createSchema = z.object({
  changeType: z.string().min(1),
  notificationUrl: z.url({ protocol: /^https$/ }),
  lifecycleNotificationUrl: z.url({ protocol: /^https$/ }).optional(),
  resource: z.string().regex(/messages/i),
  expirationDateTime: z.iso.datetime({ offset: true }),
  clientState: z.string().max(128).optional(),
});
const renewSchema = z.object({ expirationDateTime: z.iso.datetime({ offset: true }) });

export function subscriptionJson(subscription: GraphSubscription) {
  return {
    id: subscription.id,
    resource: subscription.resource,
    changeType: subscription.changeType,
    notificationUrl: subscription.notificationUrl,
    lifecycleNotificationUrl: subscription.lifecycleNotificationUrl,
    clientState: subscription.clientState,
    expirationDateTime: new Date(subscription.expiresAt).toISOString(),
    applicationId: "fake-application",
    creatorId: "fake-creator",
  };
}

/** True when the endpoint echoes the validation token as Graph requires. */
async function validates(core: GraphCore, url: string): Promise<boolean> {
  if (core.webhook === null) return true;
  const token = `Validation: ${toBase64Url(crypto.getRandomValues(new Uint8Array(12)))}`;
  const target = new URL(url);
  target.searchParams.set("validationToken", token);
  const response = await core.webhook(
    new Request(target, { method: "POST", headers: { "content-type": "text/plain" } }),
  );
  const body = await response.text();
  return response.status === 200 && body === token;
}

function expiryOf(core: GraphCore, text: string): number | null {
  const at = Date.parse(text);
  const now = core.clock.now();
  return at > now && at <= now + FAKE_GRAPH_SUBSCRIPTION_MAX_MINUTES * MS_PER_MINUTE ? at : null;
}

export function subscriptionRoutes(core: GraphCore): Hono {
  const app = new Hono();
  const live = (c: Context) => {
    const subscription = core.world.subscriptions.get(c.req.param("id") ?? "");
    const account = accountOf(core, c.req.header("authorization"));
    if (!subscription || subscription.removed || account?.address !== subscription.address)
      return null;
    return subscription.expiresAt > core.clock.now() ? subscription : null;
  };
  const gone = () => graphError(404, "The object was not found.");
  app.use("/v1.0/subscriptions/*", async (c, next) =>
    accountOf(core, c.req.header("authorization")) === null
      ? graphError(401, "Access token is invalid.")
      : next(),
  );

  app.post("/v1.0/subscriptions", async (c) => {
    const account = accountOf(core, c.req.header("authorization"));
    const input = createSchema.safeParse(await c.req.json().catch(() => null));
    if (account === null) return graphError(401, "Access token is invalid.");
    if (!input.success) return graphError(400, "Invalid subscription request.");
    const expiresAt = expiryOf(core, input.data.expirationDateTime);
    if (expiresAt === null) return graphError(400, "Subscription expiration is out of range.");
    const urls = [input.data.notificationUrl, input.data.lifecycleNotificationUrl];
    for (const url of urls)
      if (url !== undefined && !(await validates(core, url)))
        return graphError(400, "Subscription validation request failed.");
    const subscription: GraphSubscription = {
      id: crypto.randomUUID(),
      address: account.address,
      resource: input.data.resource,
      changeType: input.data.changeType,
      notificationUrl: input.data.notificationUrl,
      lifecycleNotificationUrl: input.data.lifecycleNotificationUrl ?? null,
      clientState: input.data.clientState ?? null,
      expiresAt,
      removed: false,
      reauthorizationRequired: false,
    };
    core.world.subscriptions.set(subscription.id, subscription);
    return c.json(subscriptionJson(subscription), 201);
  });
  app.get("/v1.0/subscriptions/:id", (c) => {
    const subscription = live(c);
    return subscription === null ? gone() : c.json(subscriptionJson(subscription));
  });
  app.patch("/v1.0/subscriptions/:id", async (c) => {
    const subscription = live(c);
    if (subscription === null) return gone();
    const input = renewSchema.safeParse(await c.req.json().catch(() => null));
    const expiresAt = input.success ? expiryOf(core, input.data.expirationDateTime) : null;
    if (expiresAt === null) return graphError(400, "Subscription expiration is out of range.");
    subscription.expiresAt = expiresAt;
    subscription.reauthorizationRequired = false;
    return c.json(subscriptionJson(subscription));
  });
  app.post("/v1.0/subscriptions/:id/reauthorize", (c) => {
    const subscription = live(c);
    if (subscription === null) return gone();
    subscription.reauthorizationRequired = false;
    return c.body(null, 204);
  });
  app.delete("/v1.0/subscriptions/:id", (c) => {
    const subscription = live(c);
    if (subscription === null) return gone();
    subscription.removed = true;
    return c.body(null, 204);
  });
  return app;
}

function post(url: string, value: unknown[]): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ value }),
  });
}

/** The change notification Graph POSTs for a new message. */
export function changeRequest(
  subscription: GraphSubscription,
  userId: string,
  messageId: string,
  clientState: string | null,
): Request {
  return post(subscription.notificationUrl, [
    {
      subscriptionId: subscription.id,
      subscriptionExpirationDateTime: new Date(subscription.expiresAt).toISOString(),
      changeType: "created",
      resource: `Users/${userId}/Messages/${messageId}`,
      resourceData: {
        "@odata.type": "#Microsoft.Graph.Message",
        "@odata.id": `Users/${userId}/Messages/${messageId}`,
        id: messageId,
      },
      clientState,
      tenantId: FAKE_MICROSOFT_TENANT,
    },
  ]);
}

/** The lifecycle notification Graph POSTs, to the lifecycle URL when the subscription has one. */
export function lifecycleRequest(
  subscription: GraphSubscription,
  event: LifecycleEvent,
  clientState: string | null,
): Request {
  return post(subscription.lifecycleNotificationUrl ?? subscription.notificationUrl, [
    {
      subscriptionId: subscription.id,
      subscriptionExpirationDateTime: new Date(subscription.expiresAt).toISOString(),
      lifecycleEvent: event,
      clientState,
      organizationId: FAKE_MICROSOFT_TENANT,
      resource: subscription.resource,
    },
  ]);
}
