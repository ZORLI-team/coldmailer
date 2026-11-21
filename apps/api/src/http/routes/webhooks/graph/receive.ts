/**
 * `POST /v1/webhooks/graph/{channel}`: where Microsoft 365 mailboxes'
 * Graph subscriptions call back (F-044). `notifications` is each
 * subscription's notificationUrl, `lifecycle` its lifecycleNotificationUrl.
 * Public, because Graph authenticates with the subscription's clientState
 * instead of signing in (AC-F044-3):
 *
 * - With `?validationToken=…` (Graph checking the URL when a subscription is
 *   made), the token is answered as plain text, as Graph requires, and
 *   nothing else happens.
 * - Otherwise the body's notifications are acted on only when their
 *   subscription and clientState match (`notify.ts`); 202 as Graph expects.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { graphValidationToken } from "@ce/adapters/mail/graph";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { defineRoute, PUBLIC } from "../../../registry.ts";
import { errorResponse } from "../../platform/error-schema.ts";
import { receiveNotifications } from "./notify.ts";
import { graphWebhookOverrides } from "./overrides.ts";
import {
  graphChannelParamsSchema,
  graphNotificationReceiptSchema,
  graphValidationQuerySchema,
} from "./schemas.ts";

export const receiveGraphNotificationRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/{channel}",
    operationId: "receiveGraphNotification",
    tags: ["webhooks"],
    summary: "Receive a Microsoft Graph notification",
    description:
      "Graph's change notifications (`notifications`) and lifecycle notifications " +
      "(`lifecycle`: reauthorizationRequired, subscriptionRemoved, missed) for Microsoft 365 " +
      "mailboxes, `{ value: [{ subscriptionId, clientState, ... }] }`. Each must name a " +
      "subscription this server keeps and carry its clientState. With `validationToken` in the " +
      "query, Graph is validating the URL: the token is answered as plain text.",
    request: { params: graphChannelParamsSchema, query: graphValidationQuerySchema },
    responses: {
      200: {
        description: "A validation request: the validation token, as plain text.",
        content: { "text/plain": { schema: z.string() } },
      },
      202: {
        description: "The notifications were verified and acted on.",
        content: { "application/json": { schema: graphNotificationReceiptSchema } },
      },
      400: errorResponse(
        "The body is not Graph's notification shape, or the validation token is empty.",
      ),
      401: errorResponse("No notification named a subscription of ours with its clientState."),
    },
  }),
  handler: async (c) => {
    if (c.req.query("validationToken") !== undefined) {
      const token = graphValidationToken(c.req.url);
      if (token === null)
        throw new AppError(CORE_ERRORS.invalidInput, { details: { source: "validationToken" } });
      return c.text(token, 200, { "content-type": "text/plain; charset=utf-8" });
    }
    const receipt = await receiveNotifications({
      runtime: createEventRuntime(c.env, { now: () => graphWebhookOverrides().now() }),
      kv: c.env.CACHE,
      logger: c.get("logger"),
      correlationId: c.get("correlationId"),
      body: await c.req.json<unknown>().catch(() => null),
    });
    return c.json(receipt, 202);
  },
});
