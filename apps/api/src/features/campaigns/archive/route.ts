/**
 * `POST /v1/campaigns/{id}/archive` (T-080): ends a draft, running or
 * paused campaign with `campaigns.launch`, releases its company claims and
 * stops its enrolments (`archive/index.ts`); answers the archived campaign.
 */
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { notFound, TAGS } from "../http/campaign-routes.ts";
import { campaignContextOf } from "../http/context.ts";
import { campaignParamsSchema, campaignSchema } from "../http/schemas.ts";
import { campaignView } from "../view.ts";
import { archiveCampaign } from "./index.ts";

export const archiveCampaignRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/{id}/archive",
    operationId: "archiveCampaign",
    tags: TAGS,
    summary:
      "Archive a campaign: its enrolments stop, its companies are released, its results stay",
    request: { params: campaignParamsSchema },
    responses: {
      200: jsonResponse("The campaign, archived.", campaignSchema),
      ...signInRefusals(CAMPAIGNS_LAUNCH),
      404: notFound,
      409: errorResponse("The campaign is already archived (`campaign.wrong_state`)."),
    },
  }),
  handler: async (c: Context<AppEnv>) => {
    const context = await campaignContextOf(c);
    const { id } = campaignParamsSchema.parse(c.req.param());
    const campaign = await archiveCampaign(context, id);
    const { runtime, member } = context;
    return c.json(
      await campaignView(runtime.db, member.workspaceId, campaign, [], runtime.now()),
      200,
    );
  },
});
