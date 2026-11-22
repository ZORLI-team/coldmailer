/**
 * The shared template library (F-035): list the persona and sequence
 * templates kept in BuildBase Collections (AC-F035-1), and start from one,
 * which copies it into the workspace as a new item of the caller
 * (AC-F035-2): a personal persona, or a sequence they created.
 */
import type { Logger } from "@ce/core/logger";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { personaSchema } from "../../personas/http/schemas.ts";
import { personaView } from "../../personas/http/views.ts";
import { sequenceSchema } from "../../sequences/http/schemas.ts";
import { sequenceView } from "../../sequences/http/views.ts";
import type { TemplateList } from "../library.ts";
import type { Template, TemplateKind } from "../model.ts";
import { startPersona, startSequence } from "../start.ts";
import { CAMPAIGNS_LAUNCH, libraryOf, PERSONAS_UPDATE, RESOURCES_READ } from "./context.ts";
import {
  libraryQuerySchema,
  personaTemplateListSchema,
  sequenceTemplateListSchema,
  startPersonaSchema,
  startSequenceSchema,
  templateParamsSchema,
} from "./schemas.ts";

const TAGS = ["template-library"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const notFound = errorResponse("No such template in the library (`template_library.not_found`).");
const unusable = errorResponse(
  "The template fails its check (`template_library.template_invalid`), or the offer named is not in this workspace (`persona.offer_not_found`).",
);
const unavailable = errorResponse(
  "BuildBase did not answer and no copy was cached (`dependency.unavailable`), or refused the org API token (`buildbase.api_token_refused`).",
);

/** The list as answered; records that failed their check are logged by kind and count only. */
function answer<T extends Template>(logger: Logger, kind: TemplateKind, list: TemplateList<T>) {
  if (list.skipped > 0)
    logger.warn("templates left out of the library", { kind, count: list.skipped });
  return { items: [...list.items], industries: [...list.industries], skipped: list.skipped };
}

export const listPersonaTemplatesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/personas",
    operationId: "listLibraryPersonas",
    tags: TAGS,
    summary: "The persona templates every workspace may start from",
    request: { query: libraryQuerySchema },
    responses: {
      200: json("The persona templates, in the library's order.", personaTemplateListSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      503: unavailable,
    },
  }),
  handler: async (c) => {
    const { library, logger } = await libraryOf(c);
    const list = await library.personas(c.req.valid("query"));
    return c.json(answer(logger, "persona", list), 200);
  },
});

export const startPersonaTemplateRoute = defineRoute({
  permission: PERSONAS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/personas/{id}/start",
    operationId: "startLibraryPersona",
    tags: TAGS,
    summary: "Copy a persona template into the workspace as your own personal persona",
    request: { params: templateParamsSchema, body: body(startPersonaSchema) },
    responses: {
      201: json("The new persona at version 1, personal.", personaSchema),
      400: errorResponse("A field is missing, too long, or out of range."),
      401: signedOut,
      403: errorResponse(`Missing \`${PERSONAS_UPDATE}\`.`),
      404: notFound,
      422: unusable,
      503: unavailable,
    },
  }),
  handler: async (c) => {
    const { library, member, runtime } = await libraryOf(c);
    const { name, offerId } = c.req.valid("json");
    const created = await startPersona(library, { db: runtime.db, newId: runtime.newId }, member, {
      templateId: c.req.valid("param").id,
      name,
      offerId,
    });
    return c.json(personaView(created, member.userId), 201);
  },
});

export const listSequenceTemplatesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/sequences",
    operationId: "listLibrarySequences",
    tags: TAGS,
    summary: "The sequence templates every workspace may start from",
    request: { query: libraryQuerySchema },
    responses: {
      200: json("The sequence templates, in the library's order.", sequenceTemplateListSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      503: unavailable,
    },
  }),
  handler: async (c) => {
    const { library, logger } = await libraryOf(c);
    const list = await library.sequences(c.req.valid("query"));
    return c.json(answer(logger, "sequence", list), 200);
  },
});

export const startSequenceTemplateRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/sequences/{id}/start",
    operationId: "startLibrarySequence",
    tags: TAGS,
    summary: "Copy a sequence template into the workspace as a new sequence of yours",
    request: { params: templateParamsSchema, body: body(startSequenceSchema) },
    responses: {
      201: json("The new sequence at version 1.", sequenceSchema),
      400: errorResponse("A field is missing or too long."),
      401: signedOut,
      403: errorResponse(`Missing \`${CAMPAIGNS_LAUNCH}\`.`),
      404: notFound,
      422: errorResponse("The template fails its check (`template_library.template_invalid`)."),
      503: unavailable,
    },
  }),
  handler: async (c) => {
    const { library, member, runtime } = await libraryOf(c);
    const created = await startSequence(library, runtime, member, {
      templateId: c.req.valid("param").id,
      name: c.req.valid("json").name,
    });
    return c.json(sequenceView(created), 201);
  },
});
