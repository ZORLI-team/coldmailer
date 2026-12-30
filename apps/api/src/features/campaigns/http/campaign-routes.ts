/**
 * Campaigns (F-042): list, create, read (with its launch checks) and change
 * them. Reading needs `resources.read`; creating and changing need
 * `campaigns.launch` (Launch or pause campaigns, docs/REFERENCE.md).
 */
import { AppError } from "@ce/core/errors";
import { CAMPAIGNS_LAUNCH, RESOURCES_READ } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  INVALID_BODY,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { launchChecks } from "../checks.ts";
import { createCampaign, updateCampaign } from "../definitions.ts";
import { CAMPAIGN_ERRORS } from "../errors.ts";
import { CAMPAIGNS, findCampaign } from "../store.ts";
import { campaignSummary, campaignView, namesFor } from "../view.ts";
import { campaignContextOf } from "./context.ts";
import {
  campaignChangesSchema,
  campaignInputSchema,
  campaignPageSchema,
  campaignParamsSchema,
  campaignSchema,
  campaignsQuerySchema,
  CAMPAIGN_FIELDS,
} from "./schemas.ts";
import { listRead, readPage } from "../../../http/lists/index.ts";
import { campaigns } from "@ce/db";

export const TAGS = ["campaigns"];
export const notFound = errorResponse("No such campaign in this workspace (`campaign.not_found`).");

export const listCampaignsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listCampaigns",
    tags: TAGS,
    summary: "The workspace's campaigns, newest first",
    request: { query: campaignsQuerySchema },
    responses: {
      200: jsonResponse("A page of campaigns.", campaignPageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const read = listRead(CAMPAIGNS, c.req.valid("query"), CAMPAIGN_FIELDS);
    const { rows, ...next } = await readPage(
      runtime.db.forWorkspace(member.workspaceId),
      campaigns,
      read,
    );
    const named = read.wants("offer", "persona", "sequence") ? rows : [];
    const names = await namesFor(runtime.db, member.workspaceId, named);
    const items = read.trim(rows.map((row) => campaignSummary(row, names, runtime.now())));
    return c.json({ items, ...next }, 200);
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
    request: { body: jsonBody(campaignInputSchema) },
    responses: {
      201: jsonResponse("The draft campaign and its launch checks.", campaignSchema),
      400: INVALID_BODY,
      ...signInRefusals(CAMPAIGNS_LAUNCH),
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
    return c.json(
      await campaignView(runtime.db, member.workspaceId, row, checks, runtime.now()),
      201,
    );
  },
});

export const getCampaignRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getCampaign",
    tags: TAGS,
    summary: "A campaign with its pool, A/B subjects, footer and launch checks",
    request: { params: campaignParamsSchema },
    responses: {
      200: jsonResponse("The campaign.", campaignSchema),
      ...signInRefusals(RESOURCES_READ),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { runtime, logger, member } = await campaignContextOf(c);
    const row = await findCampaign(runtime.db, member.workspaceId, c.req.valid("param").id);
    if (row === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
    const checks = await launchChecks(runtime, logger, member.workspaceId, row);
    return c.json(
      await campaignView(runtime.db, member.workspaceId, row, checks, runtime.now()),
      200,
    );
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
    request: { params: campaignParamsSchema, body: jsonBody(campaignChangesSchema) },
    responses: {
      200: jsonResponse("The campaign and its launch checks.", campaignSchema),
      400: INVALID_BODY,
      ...signInRefusals(CAMPAIGNS_LAUNCH),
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
    return c.json(
      await campaignView(runtime.db, member.workspaceId, row, checks, runtime.now()),
      200,
    );
  },
});
