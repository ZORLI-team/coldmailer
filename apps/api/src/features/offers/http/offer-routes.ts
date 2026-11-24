/**
 * Offers (F-033): list, create, read (any version) and save a new version.
 * Reading needs `resources.read`; creating and editing need
 * `offers.update` (docs/permissions.md). Offers are shared within the
 * workspace (AC-F033-1).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { offerPage } from "../store.ts";
import { createOffer, offerDefinition, saveOfferVersion, type OfferContent } from "../versions.ts";
import { OFFERS_UPDATE, offersOf, RESOURCES_READ } from "./context.ts";
import {
  offerInputSchema,
  offerPageSchema,
  offerParamsSchema,
  offerSchema,
  offerVersionInputSchema,
  pageQuerySchema,
  versionQuerySchema,
} from "./schemas.ts";
import { nextOf, offerSummary, offerView } from "./views.ts";
import { archivedQuery, wantsArchived } from "../../archiving/query.ts";

const TAGS = ["offers"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const invalid = errorResponse(
  "A field is missing, too long, or the address is not a public https one.",
);

export const listOffersRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listOffers",
    tags: TAGS,
    summary: "The workspace's offers, newest first",
    request: { query: pageQuerySchema.extend(archivedQuery) },
    responses: {
      200: json("A page of offers.", offerPageSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const query = c.req.valid("query");
    const [rows, used] = await Promise.all([
      offerPage(context.workspace, query.before ?? null, wantsArchived(query)),
      context.draftsOfferId(),
    ]);
    return c.json(
      { items: rows.map((row) => offerSummary(row, row.id === used)), next: nextOf(rows) },
      200,
    );
  },
});

export const createOfferRoute = defineRoute({
  idempotent: true,
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createOffer",
    tags: TAGS,
    summary: "Create an offer (its version 1), shared with the workspace",
    request: {
      body: { required: true, content: { "application/json": { schema: offerInputSchema } } },
    },
    responses: {
      201: json("The offer at version 1.", offerSchema),
      400: invalid,
      401: signedOut,
      403: errorResponse(`Missing \`${OFFERS_UPDATE}\`.`),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const created = await createOffer(
      { db: context.db, newId: context.runtime.newId },
      context.workspaceId,
      c.req.valid("json") satisfies OfferContent,
      context.userId,
    );
    return c.json(offerView(created, created.offer.id === (await context.draftsOfferId())), 201);
  },
});

export const getOfferRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getOffer",
    tags: TAGS,
    summary: "An offer at its current (or a named) version, with its approved answers",
    request: { params: offerParamsSchema, query: versionQuerySchema },
    responses: {
      200: json("The offer.", offerSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("No such offer or version in this workspace."),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const { id } = c.req.valid("param");
    const definition = await offerDefinition(
      context.db,
      context.workspaceId,
      id,
      c.req.valid("query").version,
    );
    return c.json(offerView(definition, id === (await context.draftsOfferId())), 200);
  },
});

export const saveOfferRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/{id}",
    operationId: "saveOfferVersion",
    tags: TAGS,
    summary: "Save a new version of an offer; earlier versions stay readable",
    request: {
      params: offerParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: offerVersionInputSchema } },
      },
    },
    responses: {
      200: json("The offer at its new version.", offerSchema),
      400: invalid,
      401: signedOut,
      403: errorResponse(`Missing \`${OFFERS_UPDATE}\`.`),
      404: errorResponse("No such offer in this workspace."),
      409: errorResponse("Someone saved a newer version first (`offer.version_changed`)."),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const { id } = c.req.valid("param");
    const { version, ...content } = c.req.valid("json");
    const saved = await saveOfferVersion(
      context.db,
      context.workspaceId,
      id,
      { content, basedOn: version },
      context.userId,
    );
    return c.json(offerView(saved, id === (await context.draftsOfferId())), 200);
  },
});
