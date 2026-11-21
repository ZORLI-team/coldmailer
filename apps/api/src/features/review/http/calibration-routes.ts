/**
 * A persona's calibration and proposed changes (F-041), registered beside
 * the personas under `/v1/personas`: reading needs `resources.read`;
 * starting a calibration, marking its companies and applying or
 * dismissing a proposed change need `offers.update`, as editing a persona
 * does.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { markCompany } from "../calibration/marks.ts";
import { startCalibration } from "../calibration/start.ts";
import { calibrationView } from "../calibration/view.ts";
import { applyProposal, dismissProposal } from "../proposals/decide.ts";
import { reviewContextOf, starterOf } from "./context.ts";
import {
  appliedSchema,
  calibrationSchema,
  markParamsSchema,
  markSchema,
  personaParamsSchema,
  proposalKeySchema,
} from "./schemas.ts";

export const RESOURCES_READ = "resources.read";
export const OFFERS_UPDATE = "offers.update";
const TAGS = ["review"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const refusals = (permission: string) => ({
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${permission}\`.`),
});
const noPersona = errorResponse("No such persona you may see (`persona.not_found`).");

export const getCalibrationRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/calibration",
    operationId: "getCalibration",
    tags: TAGS,
    summary: "A persona's calibration sample with marks, and its proposed changes",
    request: { params: personaParamsSchema },
    responses: {
      200: json(
        "The calibration (null before the first) and the open proposals.",
        calibrationSchema,
      ),
      ...refusals(RESOURCES_READ),
      404: noPersona,
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    return c.json(await calibrationView(runtime.db, member, c.req.valid("param").id), 200);
  },
});

export const startCalibrationRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/calibration",
    operationId: "startCalibration",
    tags: TAGS,
    summary: "Research a sample of the workspace's companies for the persona's current version",
    request: { params: personaParamsSchema },
    responses: {
      201: json("The new sample; each company's research has started.", calibrationSchema),
      ...refusals(OFFERS_UPDATE),
      404: noPersona,
      409: errorResponse("The workspace is archived."),
      422: errorResponse("There are no companies to research (`calibration.no_companies`)."),
      503: errorResponse("Research could not be started just now; try again."),
    },
  }),
  handler: async (c) => {
    const starter = await starterOf(c);
    const { member } = await reviewContextOf(c);
    const personaId = c.req.valid("param").id;
    await startCalibration(starter, member, { personaId, correlationId: c.get("correlationId") });
    return c.json(await calibrationView(starter.runtime.db, member, personaId), 201);
  },
});

export const markRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/{id}/calibration/marks/{companyId}",
    operationId: "markCalibrationCompany",
    tags: TAGS,
    summary: "Mark a calibration sample company a fit or not a fit",
    request: { params: markParamsSchema, body: body(markSchema) },
    responses: {
      200: json("The calibration with the mark.", calibrationSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(OFFERS_UPDATE),
      404: errorResponse("No such persona, or the company is not in its sample."),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { id, companyId } = c.req.valid("param");
    await markCompany(context, context.member, {
      personaId: id,
      companyId,
      mark: c.req.valid("json").mark,
    });
    return c.json(await calibrationView(context.runtime.db, context.member, id), 200);
  },
});

export const applyProposalRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/proposals/apply",
    operationId: "applyPersonaProposal",
    tags: TAGS,
    summary: "Save the persona's next version with one proposed change",
    request: { params: personaParamsSchema, body: body(proposalKeySchema) },
    responses: {
      200: json("The persona's new version.", appliedSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(OFFERS_UPDATE),
      404: errorResponse("No such persona, or no open proposal with this key."),
      409: errorResponse(
        "The persona already says this (`proposal.no_longer_applies`), or it changed meanwhile.",
      ),
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    const version = await applyProposal(runtime.db, member, {
      personaId: c.req.valid("param").id,
      key: c.req.valid("json").key,
      now: runtime.now(),
    });
    return c.json({ version }, 200);
  },
});

export const dismissProposalRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/proposals/dismiss",
    operationId: "dismissPersonaProposal",
    tags: TAGS,
    summary: "Dismiss a proposed persona change; it is not proposed again",
    request: { params: personaParamsSchema, body: body(proposalKeySchema) },
    responses: {
      200: json("The calibration and the proposals still open.", calibrationSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(OFFERS_UPDATE),
      404: errorResponse("No such persona, or no open proposal with this key."),
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    const personaId = c.req.valid("param").id;
    await dismissProposal(runtime.db, member, {
      personaId,
      key: c.req.valid("json").key,
      now: runtime.now(),
    });
    return c.json(await calibrationView(runtime.db, member, personaId), 200);
  },
});
