/**
 * The tracking controls API (F-046), registered at `/v1/tracking`: list the
 * workspace's campaign and step controls (`resources.read`), and set a
 * campaign's or a sequence step's (`campaigns.launch`, as changing a
 * campaign does). The workspace level is the `tracking` settings section
 * (`/v1/settings/tracking`, `settings.update`).
 */
import { createRoute } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { campaigns, eq, sequences, trackingControls } from "@ce/db";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { saveControl, type ControlRow } from "../controls.ts";
import { TRACKING_ERRORS } from "../errors.ts";
import { controlsRequestOf, type ControlsRequest } from "./context.ts";
import {
  campaignParamsSchema,
  controlAnswerSchema,
  controlChangeSchema,
  controlListSchema,
  stepParamsSchema,
} from "./schemas.ts";

export const TRACKING_READ = "resources.read";
export const TRACKING_UPDATE = "campaigns.launch";

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const changeBody = {
  required: true,
  content: { "application/json": { schema: controlChangeSchema } },
};

function viewOf(row: ControlRow) {
  const campaign = row.target === "campaign";
  return {
    target: row.target,
    campaignId: campaign ? row.targetId : null,
    sequenceId: campaign ? null : row.targetId,
    position: campaign ? null : row.position,
    version: campaign ? null : row.version,
    opens: row.opens,
    clicks: row.clicks,
    untrackedLinks: row.untrackedLinks,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
  };
}

async function requireCampaign(request: ControlsRequest, campaignId: string): Promise<void> {
  const [row] = await request.db
    .forWorkspace(request.workspaceId)
    .select(campaigns, { where: eq(campaigns.id, campaignId), limit: 1 });
  if (row === undefined)
    throw new AppError(TRACKING_ERRORS.campaignNotFound, { details: { campaignId } });
}

async function requireSequence(
  request: ControlsRequest,
  sequenceId: string,
): Promise<{ version: number }> {
  const [row] = await request.db
    .forWorkspace(request.workspaceId)
    .select(sequences, { where: eq(sequences.id, sequenceId), limit: 1 });
  if (row === undefined)
    throw new AppError(TRACKING_ERRORS.sequenceNotFound, { details: { sequenceId } });
  return row;
}

export const listControlsRoute = defineRoute({
  permission: TRACKING_READ,
  route: createRoute({
    method: "get",
    path: "/controls",
    operationId: "listTrackingControls",
    tags: ["tracking"],
    summary:
      "List the tracking controls of the workspace's campaigns and of its sequences' current steps",
    responses: {
      200: json("Every campaign and step that sets its own tracking.", controlListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `resources.read` permission."),
    },
  }),
  handler: async (c) => {
    const request = await controlsRequestOf(c);
    const workspace = request.db.forWorkspace(request.workspaceId);
    const [rows, all] = await Promise.all([
      workspace.select(trackingControls),
      workspace.select(sequences),
    ]);
    const current = new Map(all.map((sequence) => [sequence.id, sequence.version]));
    const shown = rows.filter(
      (row) => row.target === "campaign" || current.get(row.targetId) === row.version,
    );
    return c.json({ controls: shown.map(viewOf) }, 200);
  },
});

export const setCampaignControlRoute = defineRoute({
  permission: TRACKING_UPDATE,
  route: createRoute({
    method: "put",
    path: "/controls/campaigns/{campaignId}",
    operationId: "setCampaignTracking",
    tags: ["tracking"],
    summary: "Set whether a campaign's emails track opens and clicks, and links never tracked",
    request: { params: campaignParamsSchema, body: changeBody },
    responses: {
      200: json("The campaign's controls.", controlAnswerSchema),
      400: errorResponse("The controls are not valid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `campaigns.launch` permission."),
      404: errorResponse("The workspace has no such campaign."),
    },
  }),
  handler: async (c) => {
    const request = await controlsRequestOf(c);
    const { campaignId } = c.req.valid("param");
    await requireCampaign(request, campaignId);
    const target = { target: "campaign", targetId: campaignId, version: 0, position: 0 } as const;
    const row = await saveControl(request.db, request, target, c.req.valid("json"));
    return c.json({ control: viewOf(row) }, 200);
  },
});

export const setStepControlRoute = defineRoute({
  permission: TRACKING_UPDATE,
  route: createRoute({
    method: "put",
    path: "/controls/sequences/{sequenceId}/steps/{position}",
    operationId: "setStepTracking",
    tags: ["tracking"],
    summary: "Set whether one step of a sequence tracks opens and clicks, and links never tracked",
    request: { params: stepParamsSchema, body: changeBody },
    responses: {
      200: json("The step's controls.", controlAnswerSchema),
      400: errorResponse("The controls are not valid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `campaigns.launch` permission."),
      404: errorResponse("The workspace has no such sequence."),
    },
  }),
  handler: async (c) => {
    const request = await controlsRequestOf(c);
    const { sequenceId, position } = c.req.valid("param");
    const { version } = await requireSequence(request, sequenceId);
    const target = { target: "step", targetId: sequenceId, version, position } as const;
    const row = await saveControl(request.db, request, target, c.req.valid("json"));
    return c.json({ control: viewOf(row) }, 200);
  },
});
