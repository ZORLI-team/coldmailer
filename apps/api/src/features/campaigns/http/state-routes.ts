/**
 * A campaign's life and its enrolments (AC-F042-1, AC-F042-4): launch a
 * draft once its checks pass, pause a running one (every enrolment waits
 * where it is) and resume it; list the enrolments it made.
 * Changing the state needs `campaigns.launch`; reading `resources.read`.
 */
import { AppError } from "@ce/core/errors";
import { CAMPAIGNS_LAUNCH, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { defineRoute } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import {
  enrollmentPageSchema,
  enrollmentsQuerySchema,
  ENROLLMENT_FIELDS,
} from "../../sequences/http/schemas.ts";
import { madeByCampaign } from "../../sequences/campaign-window.ts";
import { enrollmentsWithLook } from "../../sequences/http/views.ts";
import { ENROLLMENTS, enrollmentPage } from "../../sequences/store.ts";
import { CAMPAIGN_ERRORS } from "../errors.ts";
import { changeCampaignState } from "../lifecycle.ts";
import { findCampaign } from "../store.ts";
import { campaignView } from "../view.ts";
import { notFound, TAGS } from "./campaign-routes.ts";
import { campaignContextOf } from "./context.ts";
import { contactCounts } from "../contact-counts.ts";
import { campaignParamsSchema, campaignSchema, contactCountsSchema } from "./schemas.ts";
import { listRead } from "../../../http/lists/index.ts";

type Action = "launch" | "pause" | "resume";

const SUMMARIES: Readonly<Record<Action, string>> = Object.freeze({
  launch: "Launch a draft campaign once its mailboxes, domains and footer pass the checks",
  pause: "Pause a campaign: every enrolment waits where it is",
  resume: "Resume a paused campaign: every enrolment goes on from where it waited",
});

function stateRoute(action: Action) {
  return defineRoute({
    permission: CAMPAIGNS_LAUNCH,
    route: createRoute({
      method: "post",
      path: `/{id}/${action}`,
      operationId: `${action}Campaign`,
      tags: TAGS,
      summary: SUMMARIES[action],
      request: { params: campaignParamsSchema },
      responses: {
        200: jsonResponse("The campaign in its new state.", campaignSchema),
        ...signInRefusals(CAMPAIGNS_LAUNCH),
        404: notFound,
        409: errorResponse(
          "The campaign is not in a state that allows this (`campaign.wrong_state`).",
        ),
        422: errorResponse(
          "A launch check fails (`campaign.launch_checks_failed`; `details.problems` names them).",
        ),
      },
    }),
    handler: async (c: Context<AppEnv>) => {
      const context = await campaignContextOf(c);
      const { id } = campaignParamsSchema.parse(c.req.param());
      const { campaign, checks } = await changeCampaignState(context, id, action);
      const { runtime, member } = context;
      return c.json(
        await campaignView(runtime.db, member.workspaceId, campaign, checks, runtime.now()),
        200,
      );
    },
  });
}

export const launchCampaignRoute = stateRoute("launch");
export const pauseCampaignRoute = stateRoute("pause");
export const resumeCampaignRoute = stateRoute("resume");

export const listCampaignEnrollmentsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/enrollments",
    operationId: "listCampaignEnrollments",
    tags: TAGS,
    summary: "The campaign's enrolments, newest first",
    request: { params: campaignParamsSchema, query: enrollmentsQuerySchema },
    responses: {
      200: jsonResponse("A page of enrolments.", enrollmentPageSchema),
      ...signInRefusals(RESOURCES_READ),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const campaign = await findCampaign(runtime.db, member.workspaceId, c.req.valid("param").id);
    if (campaign === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
    const read = listRead(ENROLLMENTS, c.req.valid("query"), ENROLLMENT_FIELDS);
    const { rows, ...next } = await enrollmentPage(
      runtime.db,
      member.workspaceId,
      madeByCampaign(campaign),
      read,
    );
    const viewOf = await enrollmentsWithLook(runtime, member.workspaceId, rows, read);
    return c.json({ items: read.trim(rows.map(viewOf)), ...next }, 200);
  },
});

export const countCampaignEnrollmentsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/enrollments/counts",
    operationId: "countCampaignEnrollments",
    tags: TAGS,
    summary: "How many of the campaign's contacts are where, and which sends are stuck",
    request: { params: campaignParamsSchema },
    responses: {
      200: jsonResponse("Every contact of the campaign, counted.", contactCountsSchema),
      ...signInRefusals(RESOURCES_READ),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const campaign = await findCampaign(runtime.db, member.workspaceId, c.req.valid("param").id);
    if (campaign === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
    return c.json(
      await contactCounts(runtime.db, member.workspaceId, campaign, runtime.now()),
      200,
    );
  },
});
