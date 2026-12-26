/**
 * `PUT /v1/webhooks/buildbase/secret`: an instance admin saves the signing
 * secret the BuildBase console shows for our webhook endpoint. It goes to the
 * instance vault (`buildbase.webhook_secret`, audited, AC-F008-3) and is never
 * answered back, only its masked form (AC-F008-2). Sensitive: it needs a
 * recent sign-in.
 *
 * Once saved, the provisioning backfill runs once (T-078), so workspaces
 * created in BuildBase before the secret was saved are provisioned. The
 * secret is saved whatever the backfill meets: when BuildBase cannot list
 * the workspaces, the failure's code is logged and the admin can run
 * `POST /v1/provisioning/backfill` later.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { createRoute } from "@hono/zod-openapi";
import type { Logger } from "@ce/core/logger";
import { INSTANCE_SETTINGS_UPDATE } from "@ce/core/permissions";
import { jsonResponse, jsonBody, NOT_SIGNED_IN, INVALID_BODY } from "../../platform/responses.ts";
import type { WorkerBindings } from "../../../../config/index.ts";
import { backfillOnWorker, saveWebhookSecret } from "../../../../platform/provisioning/index.ts";
import { defineRoute } from "../../../registry.ts";
import { callerOf } from "../../events/caller.ts";
import { errorResponse } from "../../platform/error-schema.ts";
import { webhookSecretAnswerSchema, webhookSecretBodySchema } from "./schemas.ts";

/** Runs the backfill once; a failure is logged by code and does not undo the save. */
async function backfillOnce(env: WorkerBindings, logger: Logger, correlationId: Id<"cor">) {
  try {
    await backfillOnWorker(env, { logger, correlationId });
  } catch (error) {
    const code = error instanceof AppError ? error.code : CORE_ERRORS.unexpected.code;
    logger.warn("provisioning backfill after saving the webhook secret failed", { code });
  }
}

export const saveWebhookSecretRoute = defineRoute({
  permission: INSTANCE_SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/secret",
    operationId: "saveBuildBaseWebhookSecret",
    tags: ["webhooks"],
    summary: "Save BuildBase's webhook signing secret",
    request: {
      body: jsonBody(webhookSecretBodySchema),
    },
    responses: {
      200: jsonResponse(
        "The secret is saved; only its masked form is answered.",
        webhookSecretAnswerSchema,
      ),
      400: INVALID_BODY,
      401: NOT_SIGNED_IN,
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
    await backfillOnce(c.env, c.get("logger"), c.get("correlationId"));
    const { name, masked, updatedAt, updatedBy } = saved;
    return c.json({ secret: { name, masked, updatedAt, updatedBy } }, 200);
  },
});
