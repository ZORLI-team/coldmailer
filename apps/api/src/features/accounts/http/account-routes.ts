/**
 * A company's account (CR-124): what everyone at the workspace has told the
 * company, its people and who introduced or reports to whom, the notes, and
 * the conversations you may read. Relationships are added and removed here;
 * commitments and notes have their own routes.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { accountAttributes } from "../../attributes/index.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { addRelationship, removeIntroduction, removeRelationship } from "../edits.ts";
import { accountOf } from "../store.ts";
import { ACCOUNT_UPDATE, accountsOf, RESOURCES_READ } from "./context.ts";
import {
  accountParamsSchema,
  accountSchema,
  introductionParamsSchema,
  introductionSchema,
  relationshipInputSchema,
  relationshipParamsSchema,
  relationshipSchema,
} from "./schemas.ts";
import { accountView, introductionView, relationshipView } from "./views.ts";

const TAGS = ["companies"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const forbidden = errorResponse(`Missing \`${ACCOUNT_UPDATE}\`.`);

export const getAccountRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/account",
    operationId: "getAccount",
    tags: TAGS,
    summary:
      "What we have told a company: commitments, notes, people, conversations and attributes",
    description:
      "Commitments and introductions read from a mailbox show only to people who may read that mailbox; notes, manual entries and the attributes set on the company and its people (CR-127) show to everyone who may see the company.",
    request: { params: accountParamsSchema },
    responses: {
      200: json("The company's account.", accountSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("No such company in this workspace (`company.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { viewer, db, mailboxIds } = await accountsOf(c);
    const repository = db.forWorkspace(viewer.workspaceId);
    const account = await accountOf(repository, c.req.valid("param").id, mailboxIds);
    const attributes = await accountAttributes(
      repository,
      account.company.id,
      account.people.map((person) => person.id),
    );
    return c.json(accountView(account, attributes), 200);
  },
});

export const addRelationshipRoute = defineRoute({
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/account/relationships",
    operationId: "addAccountRelationship",
    tags: TAGS,
    summary: "Record who introduced someone at the company, or whom they report to",
    request: {
      params: accountParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: relationshipInputSchema } },
      },
    },
    responses: {
      201: json("The relationship.", relationshipSchema),
      401: signedOut,
      403: forbidden,
      404: errorResponse("No such company in this workspace (`company.not_found`)."),
      409: errorResponse("They already have this relationship (`account.relationship_exists`)."),
      422: errorResponse(
        "Both people must be at the company, and differ (`account.contact_not_at_company`).",
      ),
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const row = await addRelationship(edit, c.req.valid("param").id, c.req.valid("json"));
    return c.json(relationshipView(row), 201);
  },
});

export const removeRelationshipRoute = defineRoute({
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}/account/relationships/{relationshipId}",
    operationId: "removeAccountRelationship",
    tags: TAGS,
    summary: "Remove a relationship between two people at the company",
    request: { params: relationshipParamsSchema },
    responses: {
      200: json("The removed relationship.", relationshipSchema),
      401: signedOut,
      403: forbidden,
      404: errorResponse(
        "No such relationship on this company that you may see (`account.relationship_not_found`).",
      ),
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, relationshipId } = c.req.valid("param");
    return c.json(relationshipView(await removeRelationship(edit, id, relationshipId)), 200);
  },
});

export const removeIntroductionRoute = defineRoute({
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}/account/introductions/{introducedBy}/{name}",
    operationId: "removeAccountIntroduction",
    tags: TAGS,
    summary: "Remove a colleague someone named who is not a contact yet",
    description:
      "An introduction by name only (CR-130) is kept until a contact with that name is at the company. Removing it forgets the name, so it is never linked.",
    request: { params: introductionParamsSchema },
    responses: {
      200: json("The removed introduction.", introductionSchema),
      401: signedOut,
      403: forbidden,
      404: errorResponse(
        "No such introduction on this company that you may see (`account.introduction_not_found`).",
      ),
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, introducedBy, name } = c.req.valid("param");
    return c.json(introductionView(await removeIntroduction(edit, id, introducedBy, name)), 200);
  },
});
