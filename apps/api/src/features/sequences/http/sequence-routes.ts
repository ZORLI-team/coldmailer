/**
 * Sequences (F-032): list, create, read and save a new version. Reading
 * needs `resources.read`; creating and editing need `campaigns.launch`
 * (docs/permissions.md). A saved version is used by new enrolments only.
 */
import { createRoute } from "@hono/zod-openapi";
import { CAMPAIGNS_LAUNCH, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { createSequence, saveVersion, sequenceDefinition } from "../definitions.ts";
import { SEQUENCES } from "../store.ts";
import { sequencesOf } from "./context.ts";
import {
  sequencesQuerySchema,
  sequenceInputSchema,
  sequencePageSchema,
  sequenceParamsSchema,
  sequenceSchema,
  sequenceVersionInputSchema,
  versionQuerySchema,
  SEQUENCE_FIELDS,
} from "./schemas.ts";
import { sequenceSummary, sequenceView } from "./views.ts";
import { listRead, readPage } from "../../../http/lists/index.ts";
import { sequences } from "@ce/db";

const TAGS = ["sequences"];

export const listSequencesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listSequences",
    tags: TAGS,
    summary: "The workspace's sequences, newest first",
    request: { query: sequencesQuerySchema },
    responses: {
      200: jsonResponse("A page of sequences.", sequencePageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId } = await sequencesOf(c);
    const read = listRead(SEQUENCES, c.req.valid("query"), SEQUENCE_FIELDS);
    const { rows, ...next } = await readPage(runtime.db.forWorkspace(workspaceId), sequences, read);
    return c.json({ items: read.trim(rows.map(sequenceSummary)), ...next }, 200);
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
      body: jsonBody(sequenceInputSchema),
    },
    responses: {
      201: jsonResponse("The sequence and its steps.", sequenceSchema),
      400: errorResponse("A step is missing or its template is not readable."),
      ...signInRefusals(CAMPAIGNS_LAUNCH),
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
      200: jsonResponse("The sequence and the version's steps.", sequenceSchema),
      ...signInRefusals(RESOURCES_READ),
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
      body: jsonBody(sequenceVersionInputSchema),
    },
    responses: {
      200: jsonResponse("The sequence at its new version.", sequenceSchema),
      400: errorResponse("A step is missing or its template is not readable."),
      ...signInRefusals(CAMPAIGNS_LAUNCH),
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
