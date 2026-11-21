/**
 * `POST /v1/provisioning/backfill`: an instance admin provisions the
 * BuildBase workspaces created before the webhook signing secret was saved,
 * which no webhook will ever provision (T-078, CR-027). BuildBase's list is
 * read with the service session (CR-009); each missing workspace is
 * provisioned exactly as a verified `workspace.created` does. Sensitive: it
 * needs a recent sign-in.
 */
import { createRoute } from "@hono/zod-openapi";
import { backfillOnWorker } from "../../../platform/provisioning/index.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { backfillAnswerSchema } from "./schemas.ts";

export const PROVISIONING_BACKFILL = "instance_settings.update";

export const backfillRoute = defineRoute({
  permission: PROVISIONING_BACKFILL,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/backfill",
    operationId: "backfillProvisioning",
    tags: ["provisioning"],
    summary: "Provision BuildBase workspaces no webhook provisioned",
    description:
      "Lists the organisation's workspaces in BuildBase with the service session and " +
      "provisions each one that is not provisioned yet, as a verified `workspace.created` " +
      "would. Provisioned and archived workspaces are left unchanged.",
    responses: {
      200: {
        description: "How many workspaces were provisioned and how many were skipped.",
        content: { "application/json": { schema: backfillAnswerSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin, or the sign-in is not recent enough."),
      503: errorResponse("BuildBase did not answer or refused the org API token."),
    },
  }),
  handler: async (c) => {
    const result = await backfillOnWorker(c.env, {
      logger: c.get("logger"),
      correlationId: c.get("correlationId"),
    });
    return c.json(result, 200);
  },
});
