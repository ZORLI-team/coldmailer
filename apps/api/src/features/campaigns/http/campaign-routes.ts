/**
 * Campaigns (F-042): list, create, read (with its launch checks) and change
 * them. Reading needs `resources.read`; creating and changing need
 * `campaigns.launch` (Launch or pause campaigns, docs/REFERENCE.md).
 */
import { CAMPAIGNS_PAGE_SIZE } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { launchChecks } from "../checks.ts";
import { createCampaign, updateCampaign } from "../definitions.ts";
import { CAMPAIGN_ERRORS } from "../errors.ts";
import { campaignPage, findCampaign } from "../store.ts";
import { campaignSummary, campaignView, namesFor } from "../view.ts";
import { campaignContextOf } from "./context.ts";
import {
  campaignChangesSchema,
  campaignInputSchema,
  campaignPageSchema,
  campaignParamsSchema,
  campaignSchema,
  pageQuerySchema,
} from "./schemas.ts";

export const RESOURCES_READ = "resources.read";
export const CAMPAIGNS_LAUNCH = "campaigns.launch";
export const TAGS = ["campaigns"];
export const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
export const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
export const refusals = (permission: string) => ({
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${permission}\`.`),
});
export const notFound = errorResponse("No such campaign in this workspace (`campaign.not_found`).");

export const listCampaignsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listCampaigns",
    tags: TAGS,
    summary: "The workspace's campaigns, newest first",
    request: { query: pageQuerySchema },
    responses: {
      200: json("A page of campaigns.", campaignPageSchema),
      ...refusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const rows = await campaignPage(
      runtime.db,
      member.workspaceId,
      c.req.valid("query").before ?? null,
    );
    const names = await namesFor(runtime.db, member.workspaceId, rows);
    const last = rows.at(-1);
    const next = rows.length === CAMPAIGNS_PAGE_SIZE && last !== undefined ? last.id : null;
    return c.json({ items: rows.map((row) => campaignSummary(row, names)), next }, 200);
  },
});

export const createCampaignRoute = defineRoute({
  idempotent: true,
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createCampaign",
    tags: TAGS,
    summary: "Create a draft campaign: offer, persona version, sequence, mailbox pool",
    request: { body: body(campaignInputSchema) },
    responses: {
      201: json("The draft campaign and its launch checks.", campaignSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(CAMPAIGNS_LAUNCH),
      404: errorResponse(
        "The persona (or its version), offer, sequence or a mailbox does not exist here.",
      ),
      409: errorResponse(
        "Another campaign already runs the sequence (`campaign.sequence_in_use`).",
      ),
    },
  }),
  handler: async (c) => {
    const context = await campaignContextOf(c);
    const row = await createCampaign(context, c.req.valid("json"));
    const { runtime, logger, member } = context;
    const checks = await launchChecks(runtime, logger, member.workspaceId, row);
    return c.json(await campaignView(runtime.db, member.workspaceId, row, checks), 201);
  },
});

export const getCampaignRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getCampaign",
    tags: TAGS,
    summary: "A campaign with its pool, A/B subjects, footer, models and launch checks",
    request: { params: campaignParamsSchema },
    responses: {
      200: json("The campaign.", campaignSchema),
      ...refusals(RESOURCES_READ),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { runtime, logger, member } = await campaignContextOf(c);
    const row = await findCampaign(runtime.db, member.workspaceId, c.req.valid("param").id);
    if (row === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
    const checks = await launchChecks(runtime, logger, member.workspaceId, row);
    return c.json(await campaignView(runtime.db, member.workspaceId, row, checks), 200);
  },
});

export const updateCampaignRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "put",
    path: "/{id}",
    operationId: "updateCampaign",
    tags: TAGS,
    summary: "Change a campaign: name, offer, persona version, pool, A/B subjects or footer",
    request: { params: campaignParamsSchema, body: body(campaignChangesSchema) },
    responses: {
      200: json("The campaign and its launch checks.", campaignSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(CAMPAIGNS_LAUNCH),
      404: errorResponse("No such campaign, or something it names does not exist here."),
      409: errorResponse(
        "The sequence can change only while it is a draft, or another campaign runs it; an archived campaign does not change.",
      ),
    },
  }),
  handler: async (c) => {
    const context = await campaignContextOf(c);
    const row = await updateCampaign(context, c.req.valid("param").id, c.req.valid("json"));
    const { runtime, logger, member } = context;
    const checks = await launchChecks(runtime, logger, member.workspaceId, row);
    return c.json(await campaignView(runtime.db, member.workspaceId, row, checks), 200);
  },
});
