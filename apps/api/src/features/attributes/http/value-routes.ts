/**
 * Attribute values (CR-127): what one company, contact or member holds for
 * each attribute, under `/v1/attributes/values/{target}/{entityId}`. `me`
 * names yourself as a member. Reading needs `resources.read`; setting and
 * clearing `threads.label`, and another member's also `settings.update`. A
 * member value is set only on a member of the workspace, as BuildBase lists
 * them (CR-128, `members.ts`).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { attributesOf as valuesFor, checkEntity, clearValue, setValue } from "../values.ts";
import { ATTRIBUTES_SET, attributesOf, entityOf, mayChange, RESOURCES_READ } from "./context.ts";
import { checkMember } from "./members.ts";
import {
  valueInputSchema,
  valueParamsSchema,
  valueSchema,
  valuesParamsSchema,
  valuesSchema,
} from "./schemas.ts";
import { valueView } from "./views.ts";

const TAGS = ["attributes"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const forbidden = errorResponse(
  `Missing \`${ATTRIBUTES_SET}\`; another member's also need \`settings.update\` (\`attribute.member_not_you\`).`,
);
const missing = errorResponse(
  "No such attribute, company or contact in this workspace (`attribute.not_found`, `attribute.entity_not_found`).",
);
const missingOnSet = errorResponse(
  "No such attribute, company, contact or member in this workspace (`attribute.not_found`, `attribute.entity_not_found`, `attribute.member_not_found`).",
);
const misfit = errorResponse(
  "The attribute applies to other records, or the value does not fit its type (`attribute.wrong_target`, `attribute.invalid_value`).",
);

export const getAttributeValuesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/values/{target}/{entityId}",
    operationId: "getAttributeValues",
    tags: TAGS,
    summary: "Read a company's, contact's or member's attributes, set or not",
    request: { params: valuesParamsSchema },
    responses: {
      200: json("Every attribute in use for this kind of record, with its value.", valuesSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: missing,
    },
  }),
  handler: async (c) => {
    const { repository, userId } = await attributesOf(c);
    const params = c.req.valid("param");
    const entityId = entityOf(params.target, params.entityId, userId);
    await checkEntity(repository, params.target, entityId);
    const items = await valuesFor(repository, params.target, entityId);
    return c.json({ target: params.target, entityId, items: items.map(valueView) }, 200);
  },
});

export const setAttributeValueRoute = defineRoute({
  permission: ATTRIBUTES_SET,
  route: createRoute({
    method: "put",
    path: "/values/{target}/{entityId}/{attributeId}",
    operationId: "setAttributeValue",
    tags: TAGS,
    summary:
      "Set one attribute of a company, contact or member; reply drafts and first emails read it",
    request: {
      params: valueParamsSchema,
      body: { required: true, content: { "application/json": { schema: valueInputSchema } } },
    },
    responses: {
      200: json("The attribute with its value.", valueSchema),
      401: signedOut,
      403: forbidden,
      404: missingOnSet,
      409: errorResponse("The attribute is archived (`attribute.archived`)."),
      422: misfit,
    },
  }),
  handler: async (c) => {
    const { context, userId } = await attributesOf(c);
    const params = c.req.valid("param");
    const entityId = entityOf(params.target, params.entityId, userId);
    await mayChange(c, params.target, entityId, userId);
    if (params.target === "member") await checkMember(c, entityId, userId);
    const saved = await setValue(
      context,
      params.target,
      entityId,
      params.attributeId,
      c.req.valid("json").value,
    );
    return c.json(valueView(saved), 200);
  },
});

export const clearAttributeValueRoute = defineRoute({
  permission: ATTRIBUTES_SET,
  route: createRoute({
    method: "delete",
    path: "/values/{target}/{entityId}/{attributeId}",
    operationId: "clearAttributeValue",
    tags: TAGS,
    summary: "Clear one attribute of a company, contact or member",
    request: { params: valueParamsSchema },
    responses: {
      200: json("The attribute, now without a value.", valueSchema),
      401: signedOut,
      403: forbidden,
      404: missing,
      422: misfit,
    },
  }),
  handler: async (c) => {
    const { context, userId } = await attributesOf(c);
    const params = c.req.valid("param");
    const entityId = entityOf(params.target, params.entityId, userId);
    await mayChange(c, params.target, entityId, userId);
    const cleared = await clearValue(context, params.target, entityId, params.attributeId);
    return c.json(valueView({ definition: cleared.definition, value: null }), 200);
  },
});
