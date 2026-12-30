/**
 * Offers (F-033): list, create, read (any version) and save a new version.
 * Reading needs `resources.read`; creating and editing need
 * `offers.update` (docs/permissions.md). Offers are shared within the
 * workspace (AC-F033-1).
 */
import { createRoute } from "@hono/zod-openapi";
import { OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { OFFERS } from "../store.ts";
import { createOffer, offerDefinition, saveOfferVersion, type OfferContent } from "../versions.ts";
import { offersOf } from "./context.ts";
import {
  offerInputSchema,
  offerPageSchema,
  offerParamsSchema,
  offerSchema,
  offerVersionInputSchema,
  offersQuerySchema,
  versionQuerySchema,
  OFFER_FIELDS,
} from "./schemas.ts";
import { offerSummary, offerView } from "./views.ts";
import { listRead, readPage } from "../../../http/lists/index.ts";
import { offers } from "@ce/db";

const TAGS = ["offers"];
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
    request: { query: offersQuerySchema },
    responses: {
      200: jsonResponse("A page of offers.", offerPageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const read = listRead(OFFERS, c.req.valid("query"), OFFER_FIELDS);
    const [{ rows, ...next }, used] = await Promise.all([
      readPage(context.workspace, offers, read),
      read.wants("usedForDrafts") ? context.usedForDrafts() : () => false,
    ]);
    const items = read.trim(rows.map((row) => offerSummary(row, used(row.id))));
    return c.json({ items, ...next }, 200);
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
      body: jsonBody(offerInputSchema),
    },
    responses: {
      201: jsonResponse("The offer at version 1.", offerSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      422: errorResponse("No goal in use has this key (`goal.unusable`)."),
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
    return c.json(offerView(created, (await context.usedForDrafts())(created.offer.id)), 201);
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
      200: jsonResponse("The offer.", offerSchema),
      ...signInRefusals(RESOURCES_READ),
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
    return c.json(offerView(definition, (await context.usedForDrafts())(id)), 200);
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
      body: jsonBody(offerVersionInputSchema),
    },
    responses: {
      200: jsonResponse("The offer at its new version.", offerSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      422: errorResponse("No goal in use has this key (`goal.unusable`)."),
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
    return c.json(offerView(saved, (await context.usedForDrafts())(id)), 200);
  },
});
