/**
 * The workspace's attributes (CR-127): what it may record about a company,
 * a contact or one of its members, each with a key that says what it holds,
 * a title, and what it means to the AI. Everyone reads them; Owners and
 * Admins define, change, archive and restore them.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { wantsArchived } from "../../archiving/query.ts";
import {
  createDefinition,
  definitionsOf,
  setDefinitionArchived,
  updateDefinition,
} from "../store.ts";
import { ATTRIBUTES_DEFINE, attributesOf, RESOURCES_READ } from "./context.ts";
import {
  definitionChangeSchema,
  definitionInputSchema,
  definitionPageSchema,
  definitionParamsSchema,
  definitionSchema,
  listQuerySchema,
} from "./schemas.ts";
import { definitionView } from "./views.ts";

const TAGS = ["attributes"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const forbidden = errorResponse(`Missing \`${ATTRIBUTES_DEFINE}\`.`);
const missing = errorResponse("No such attribute in this workspace (`attribute.not_found`).");

export const listAttributesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listAttributes",
    tags: TAGS,
    summary: "List the attributes the workspace records about companies, contacts and members",
    description:
      "Each has a key that says what it holds, a title, and what it means to the AI; reply drafts and first emails read the values set. Archived ones only with `?archived=true`.",
    request: { query: listQuerySchema },
    responses: {
      200: json("The attributes, oldest first.", definitionPageSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { repository } = await attributesOf(c);
    const query = c.req.valid("query");
    const rows = await definitionsOf(repository, {
      appliesTo: query.appliesTo,
      archived: wantsArchived(query),
    });
    return c.json({ items: rows.map(definitionView), next: null }, 200);
  },
});

export const createAttributeRoute = defineRoute({
  permission: ATTRIBUTES_DEFINE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createAttribute",
    tags: TAGS,
    summary: "Define an attribute: its key, title, what it means to the AI, target and type",
    request: { body: body(definitionInputSchema) },
    responses: {
      201: json("The attribute.", definitionSchema),
      400: errorResponse("A field is missing, too long, or the key is not lower snake_case."),
      401: signedOut,
      403: forbidden,
      409: errorResponse(
        "Another attribute for the same records has this key (`attribute.key_taken`).",
      ),
      422: errorResponse(
        "The choices do not suit the type, or the workspace has ATTRIBUTES_MAX (`attribute.invalid_definition`, `attribute.too_many`).",
      ),
    },
  }),
  handler: async (c) => {
    const { context } = await attributesOf(c);
    const row = await createDefinition(context, c.req.valid("json"));
    return c.json(definitionView(row), 201);
  },
});

export const updateAttributeRoute = defineRoute({
  permission: ATTRIBUTES_DEFINE,
  route: createRoute({
    method: "patch",
    path: "/{attributeId}",
    operationId: "updateAttribute",
    tags: TAGS,
    summary: "Change an attribute's key, title, meaning or choices",
    description:
      "What it applies to and its type stay as they were made. Values already set stay as they are.",
    request: { params: definitionParamsSchema, body: body(definitionChangeSchema) },
    responses: {
      200: json("The attribute.", definitionSchema),
      400: errorResponse("A field is too long, or the key is not lower snake_case."),
      401: signedOut,
      403: forbidden,
      404: missing,
      409: errorResponse(
        "Another attribute for the same records has this key (`attribute.key_taken`).",
      ),
      422: errorResponse("The choices do not suit the type (`attribute.invalid_definition`)."),
    },
  }),
  handler: async (c) => {
    const { context } = await attributesOf(c);
    const row = await updateDefinition(
      context,
      c.req.valid("param").attributeId,
      c.req.valid("json"),
    );
    return c.json(definitionView(row), 200);
  },
});

function archiveRoute(archive: boolean) {
  return defineRoute({
    permission: ATTRIBUTES_DEFINE,
    route: createRoute({
      method: "post",
      path: archive ? "/{attributeId}/archive" : "/{attributeId}/restore",
      operationId: archive ? "archiveAttribute" : "restoreAttribute",
      tags: TAGS,
      summary: archive
        ? "Archive an attribute: its values are kept, and drafts and first emails stop reading them"
        : "Restore an archived attribute, with the values it had",
      request: { params: definitionParamsSchema },
      responses: {
        200: json("The attribute.", definitionSchema),
        401: signedOut,
        403: forbidden,
        404: missing,
      },
    }),
    handler: async (c) => {
      const { context } = await attributesOf(c);
      const row = await setDefinitionArchived(context, c.req.valid("param").attributeId, archive);
      return c.json(definitionView(row), 200);
    },
  });
}

export const archiveAttributeRoute = archiveRoute(true);
export const restoreAttributeRoute = archiveRoute(false);
