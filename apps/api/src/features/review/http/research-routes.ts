/**
 * Researching a persona's companies beyond calibration (CR-121), beside
 * its calibration under `/v1/personas`: reading needs `resources.read`;
 * asking for research and stopping it need `offers.update`, as starting a
 * calibration does. The runs start from the research queue, a few at a
 * time (RESEARCH_BATCH_CONCURRENCY); each costs credits in hosted mode.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { requestResearch, stopResearch } from "../research/request.ts";
import { researchView } from "../research/view.ts";
import { OFFERS_UPDATE, RESOURCES_READ } from "./calibration-routes.ts";
import { reviewContextOf } from "./context.ts";
import { personaResearchSchema, researchInputSchema } from "./research-schemas.ts";
import { personaParamsSchema } from "./schemas.ts";

const TAGS = ["review"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const refusals = (permission: string) => ({
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${permission}\`.`),
});
const noPersona = errorResponse("No such persona you may see (`persona.not_found`).");

export const getResearchRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/research",
    operationId: "getPersonaResearch",
    tags: TAGS,
    summary:
      "How many companies wait for research for the persona, and its latest research request",
    request: { params: personaParamsSchema },
    responses: {
      200: json(
        "The companies waiting and the latest request (null before the first).",
        personaResearchSchema,
      ),
      ...refusals(RESOURCES_READ),
      404: noPersona,
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    return c.json(await researchView(runtime.db, member, c.req.valid("param").id), 200);
  },
});

export const researchCompaniesRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/research",
    operationId: "researchCompanies",
    tags: TAGS,
    summary: "Research companies for the persona's current version, a few at a time",
    description:
      "Queues the companies named, or every company that still waits for research for the persona's current version (newest first), at most RESEARCH_BATCH_MAX_COMPANIES. Companies not in the workspace, on the do-not-contact list, with a run going or researched for this version already are skipped with the reason. The runs start from the research queue, RESEARCH_BATCH_CONCURRENCY at a time; in hosted mode each costs credits, and the request stops (`no_credits`) when they run out.",
    request: {
      params: personaParamsSchema,
      body: { required: false, content: { "application/json": { schema: researchInputSchema } } },
    },
    responses: {
      202: json("The request: each company queued or skipped, with why.", personaResearchSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(OFFERS_UPDATE),
      404: noPersona,
      409: errorResponse(
        "The workspace is archived (`research.workspace_inactive`), or the persona's companies are being researched already (`research_batch.running`).",
      ),
      422: errorResponse("No company waits for research (`research_batch.nothing_to_research`)."),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const personaId = c.req.valid("param").id;
    await requestResearch(context, context.member, {
      personaId,
      companyIds: c.req.valid("json").companyIds,
      correlationId: context.correlationId,
    });
    return c.json(await researchView(context.runtime.db, context.member, personaId), 202);
  },
});

export const stopResearchRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/research/stop",
    operationId: "stopPersonaResearch",
    tags: TAGS,
    summary: "Stop researching the persona's companies; runs already going finish",
    request: { params: personaParamsSchema },
    responses: {
      200: json("The stopped request.", personaResearchSchema),
      ...refusals(OFFERS_UPDATE),
      404: errorResponse(
        "No such persona, or nothing is being researched for it (`research_batch.not_running`).",
      ),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const personaId = c.req.valid("param").id;
    await stopResearch(context, context.member, personaId);
    return c.json(await researchView(context.runtime.db, context.member, personaId), 200);
  },
});
