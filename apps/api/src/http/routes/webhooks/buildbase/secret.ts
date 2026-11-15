/**
 * `PUT /v1/webhooks/buildbase/secret`: an instance admin saves the signing
 * secret the BuildBase console shows for our webhook endpoint. It goes to the
 * instance vault (`buildbase.webhook_secret`, audited, AC-F008-3) and is never
 * answered back, only its masked form (AC-F008-2). Sensitive: it needs a
 * recent sign-in.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import { saveWebhookSecret } from "../../../../platform/provisioning/index.ts";
import { defineRoute } from "../../../registry.ts";
import { callerOf } from "../../events/caller.ts";
import { errorResponse } from "../../platform/error-schema.ts";
import { webhookSecretAnswerSchema, webhookSecretBodySchema } from "./schemas.ts";

export const WEBHOOK_SECRET_UPDATE = "instance_settings.update";

export const saveWebhookSecretRoute = defineRoute({
  permission: WEBHOOK_SECRET_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/secret",
    operationId: "saveBuildBaseWebhookSecret",
    tags: ["webhooks"],
    summary: "Save BuildBase's webhook signing secret",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: webhookSecretBodySchema } },
      },
    },
    responses: {
      200: {
        description: "The secret is saved; only its masked form is answered.",
        content: { "application/json": { schema: webhookSecretAnswerSchema } },
      },
      400: errorResponse("The body is not valid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin, or the sign-in is not recent enough."),
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const { userId } = await callerOf(c);
    if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
    const saved = await saveWebhookSecret(c.env, c.req.valid("json").secret, {
      actor: userId,
      correlationId: c.get("correlationId"),
    });
    const { name, masked, updatedAt, updatedBy } = saved;
    return c.json({ secret: { name, masked, updatedAt, updatedBy } }, 200);
  },
});
