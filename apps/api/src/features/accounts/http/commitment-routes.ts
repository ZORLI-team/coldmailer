/**
 * A company's commitments (CR-124): prices quoted, discounts, terms,
 * promises and next steps. People and agents add, edit and remove them;
 * extraction adds those in messages we send. Changing one from a mailbox
 * you may not read answers 404, as if it were not there.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { addCommitment, removeCommitment, updateCommitment } from "../edits.ts";
import { ACCOUNT_UPDATE, accountsOf } from "./context.ts";
import {
  accountParamsSchema,
  commitmentChangeSchema,
  commitmentInputSchema,
  commitmentParamsSchema,
  commitmentSchema,
} from "./schemas.ts";
import { commitmentView } from "./views.ts";

const TAGS = ["companies"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const forbidden = errorResponse(`Missing \`${ACCOUNT_UPDATE}\`.`);
const missing = errorResponse(
  "No such company, or no such commitment on it that you may see (`company.not_found`, `account.commitment_not_found`).",
);
const notThere = errorResponse(
  "The person is not at this company (`account.contact_not_at_company`).",
);

export const addCommitmentRoute = defineRoute({
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/account/commitments",
    operationId: "addAccountCommitment",
    tags: TAGS,
    summary: "Record what was told to the company: a price, discount, term, promise or next step",
    description:
      "Reply drafts for anyone at the company stay consistent with it, and a draft that states a different price, discount or term needs a look. The value is read from the text.",
    request: { params: accountParamsSchema, body: body(commitmentInputSchema) },
    responses: {
      201: json("The commitment.", commitmentSchema),
      400: errorResponse("The text is missing or too long."),
      401: signedOut,
      403: forbidden,
      404: missing,
      422: notThere,
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const row = await addCommitment(edit, c.req.valid("param").id, c.req.valid("json"));
    return c.json(commitmentView(row), 201);
  },
});

export const updateCommitmentRoute = defineRoute({
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{id}/account/commitments/{commitmentId}",
    operationId: "updateAccountCommitment",
    tags: TAGS,
    summary: "Correct a commitment: its kind, text, person or date",
    request: { params: commitmentParamsSchema, body: body(commitmentChangeSchema) },
    responses: {
      200: json("The commitment as saved.", commitmentSchema),
      400: errorResponse("The text is too long."),
      401: signedOut,
      403: forbidden,
      404: missing,
      422: notThere,
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, commitmentId } = c.req.valid("param");
    const row = await updateCommitment(edit, id, commitmentId, c.req.valid("json"));
    return c.json(commitmentView(row), 200);
  },
});

export const removeCommitmentRoute = defineRoute({
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}/account/commitments/{commitmentId}",
    operationId: "removeAccountCommitment",
    tags: TAGS,
    summary: "Remove a commitment; reply drafts stop using it",
    request: { params: commitmentParamsSchema },
    responses: {
      200: json("The removed commitment.", commitmentSchema),
      401: signedOut,
      403: forbidden,
      404: missing,
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, commitmentId } = c.req.valid("param");
    return c.json(commitmentView(await removeCommitment(edit, id, commitmentId)), 200);
  },
});
