/**
 * `POST /v1/webhooks/gmail/{account}/{providerAppId}`: the push endpoint a
 * Google provider app's Pub/Sub subscription delivers to when push is on
 * (D-009, AC-F019-2). Public, because Pub/Sub signs instead of signing in:
 * its Google OIDC token is verified before the body is read (CL-SEC-03), so
 * the route declares no body schema for the validator to parse first.
 */
import { createRoute } from "@hono/zod-openapi";
import type { Id } from "@ce/core/ids";
import { jsonResponse } from "../../platform/responses.ts";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { defineRoute, PUBLIC } from "../../../registry.ts";
import { errorResponse } from "../../platform/error-schema.ts";
import { gmailPushOverrides } from "./overrides.ts";
import { receivePush } from "./receive-push.ts";
import { gmailPushParamsSchema, gmailPushReceiptSchema } from "./schemas.ts";

export const receiveGmailPushRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/{account}/{providerAppId}",
    operationId: "receiveGmailPush",
    tags: ["webhooks"],
    summary: "Receive a Gmail push from Pub/Sub",
    description:
      "Pub/Sub's push `{ message: { data, messageId }, subscription }` for a Google provider app " +
      "with a Pub/Sub topic, signed with a Google OIDC token in `Authorization` whose audience is " +
      "this URL. `account` is `instance` for an instance app, else the app's workspace id. A " +
      "verified push wakes the named mailbox's sync.",
    request: { params: gmailPushParamsSchema },
    responses: {
      200: jsonResponse(
        "The push was verified, and acted on or acknowledged.",
        gmailPushReceiptSchema,
      ),
      400: errorResponse("The push is signed, but its body does not name a mailbox."),
      401: errorResponse("The push carries no valid Google-signed token for this endpoint."),
      404: errorResponse("No Google provider app with push turned on has this address."),
      503: errorResponse("Google's signing keys could not be read; Pub/Sub tries again."),
    },
  }),
  handler: async (c) => {
    const { account, providerAppId } = c.req.valid("param");
    const url = new URL(c.req.url);
    const outcome = await receivePush({
      runtime: createEventRuntime(c.env, { now: () => gmailPushOverrides().now() }),
      kv: c.env.CACHE,
      logger: c.get("logger"),
      correlationId: c.get("correlationId"),
      url: `${url.origin}${url.pathname}`,
      authorization: c.req.header("authorization"),
      body: () => c.req.json<unknown>().catch(() => null),
      account: account === "instance" ? null : (account as Id<"ws">),
      providerAppId: providerAppId as Id<"app">,
    });
    return c.json({ received: true as const, outcome }, 200);
  },
});
