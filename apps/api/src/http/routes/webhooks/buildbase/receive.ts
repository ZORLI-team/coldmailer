/**
 * `POST /v1/webhooks/buildbase`: BuildBase's workspace and membership
 * events (F-012). Public, because BuildBase signs instead of signing in: the
 * signature over the raw body and its timestamp are checked before the body
 * is parsed (CL-SEC-03), so the route declares no body schema for the
 * validator to parse first.
 */
import { createRoute } from "@hono/zod-openapi";
import { receiveOnWorker } from "../../../../platform/provisioning/index.ts";
import { defineRoute, PUBLIC } from "../../../registry.ts";
import { errorResponse } from "../../platform/error-schema.ts";
import { receiptSchema } from "./schemas.ts";

export const receiveBuildBaseWebhookRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "receiveBuildBaseWebhook",
    tags: ["webhooks"],
    summary: "Receive a signed BuildBase webhook",
    description:
      "BuildBase's delivery `{ id, event, timestamp, data }`, signed in `x-buildbase-signature` " +
      '(`sha256=<hex HMAC-SHA256 of "<x-buildbase-timestamp>.<body>">`). Handles ' +
      "`workspace.created`, `workspace.deleted` and the `workspace.member_*` events; " +
      "acknowledges every other event.",
    responses: {
      200: {
        description: "The delivery was verified, and handled or acknowledged.",
        content: { "application/json": { schema: receiptSchema } },
      },
      400: errorResponse(
        "The delivery is signed, but its body does not name what the event needs.",
      ),
      401: errorResponse(
        "The delivery is unsigned, its signature does not match, or it is too old.",
      ),
      503: errorResponse("No webhook signing secret is saved, or the vault cannot be opened."),
    },
  }),
  handler: async (c) => {
    const receipt = await receiveOnWorker(c.env, {
      body: await c.req.text(),
      headers: c.req.raw.headers,
      logger: c.get("logger"),
      correlationId: c.get("correlationId"),
    });
    return c.json(receipt, 200);
  },
});
