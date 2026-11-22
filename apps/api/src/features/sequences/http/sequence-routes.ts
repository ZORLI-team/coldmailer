/**
 * Sequences (F-032): list, create, read and save a new version. Reading
 * needs `resources.read`; creating and editing need `campaigns.launch`
 * (docs/permissions.md). A saved version is used by new enrolments only.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { createSequence, saveVersion, sequenceDefinition } from "../definitions.ts";
import { sequencePage } from "../store.ts";
import { sequencesOf } from "./context.ts";
import {
  pageQuerySchema,
  sequenceInputSchema,
  sequencePageSchema,
  sequenceParamsSchema,
  sequenceSchema,
  sequenceVersionInputSchema,
  versionQuerySchema,
} from "./schemas.ts";
import { pageOf, sequenceSummary, sequenceView } from "./views.ts";
import { archivedQuery, wantsArchived } from "../../archiving/query.ts";

export const RESOURCES_READ = "resources.read";
export const CAMPAIGNS_LAUNCH = "campaigns.launch";
const TAGS = ["sequences"];

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");

export const listSequencesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listSequences",
    tags: TAGS,
    summary: "The workspace's sequences, newest first",
    request: { query: pageQuerySchema.extend(archivedQuery) },
    responses: {
      200: json("A page of sequences.", sequencePageSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId } = await sequencesOf(c);
    const query = c.req.valid("query");
    const rows = await sequencePage(
      runtime.db,
      workspaceId,
      query.before ?? null,
      wantsArchived(query),
    );
    return c.json(pageOf(rows, sequenceSummary), 200);
  },
});

export const createSequenceRoute = defineRoute({
  idempotent: true,
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createSequence",
    tags: TAGS,
    summary: "Create a sequence (its version 1)",
    request: {
      body: { required: true, content: { "application/json": { schema: sequenceInputSchema } } },
    },
    responses: {
      201: json("The sequence and its steps.", sequenceSchema),
      400: errorResponse("A step is missing or its template is not readable."),
      401: signedOut,
      403: errorResponse(`Missing \`${CAMPAIGNS_LAUNCH}\`.`),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId, userId } = await sequencesOf(c);
    const created = await createSequence(runtime, workspaceId, c.req.valid("json"), userId);
    return c.json(sequenceView(created), 201);
  },
});

export const getSequenceRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getSequence",
    tags: TAGS,
    summary: "A sequence with the steps of its current (or a named) version",
    request: { params: sequenceParamsSchema, query: versionQuerySchema },
    responses: {
      200: json("The sequence and the version's steps.", sequenceSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("No such sequence or version in this workspace."),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId } = await sequencesOf(c);
    const { id } = c.req.valid("param");
    const definition = await sequenceDefinition(
      runtime,
      workspaceId,
      id,
      c.req.valid("query").version,
    );
    return c.json(sequenceView(definition), 200);
  },
});

export const saveSequenceRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "put",
    path: "/{id}",
    operationId: "saveSequenceVersion",
    tags: TAGS,
    summary: "Save a new version of a sequence; running enrolments keep theirs",
    request: {
      params: sequenceParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: sequenceVersionInputSchema } },
      },
    },
    responses: {
      200: json("The sequence at its new version.", sequenceSchema),
      400: errorResponse("A step is missing or its template is not readable."),
      401: signedOut,
      403: errorResponse(`Missing \`${CAMPAIGNS_LAUNCH}\`.`),
      404: errorResponse("No such sequence in this workspace."),
      409: errorResponse("Someone saved a newer version first (`sequence.version_changed`)."),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId, userId } = await sequencesOf(c);
    const { id } = c.req.valid("param");
    const { version, ...input } = c.req.valid("json");
    const saved = await saveVersion(
      runtime,
      workspaceId,
      id,
      { ...input, basedOn: version },
      userId,
    );
    return c.json(sequenceView(saved), 200);
  },
});
