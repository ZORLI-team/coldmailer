/**
 * Personas (F-034): list the ones you may see, create one (personal or
 * shared), read one at any version, and save a new version. Reading needs
 * `resources.read`; creating and editing need `offers.update`
 * (docs/permissions.md). A personal persona is its owner's alone; sharing
 * it is `PUT /v1/resources/persona/{id}/scope` (AC-F034-4).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { offerNames } from "../store.ts";
import { createPersona, personaDefinition, savePersonaVersion } from "../versions.ts";
import { visiblePersonas } from "../visible.ts";
import { PERSONAS_UPDATE, personasOf, RESOURCES_READ } from "./context.ts";
import {
  createPersonaSchema,
  pageQuerySchema,
  personaPageSchema,
  personaParamsSchema,
  personaSchema,
  personaVersionInputSchema,
  versionQuerySchema,
} from "./schemas.ts";
import { personaSummary, personaView } from "./views.ts";
import { archivedQuery, wantsArchived } from "../../archiving/query.ts";

const TAGS = ["personas"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const invalid = errorResponse("A field is missing, too long, or out of range.");
const noOffer = errorResponse(
  "The offer named (`persona.offer_not_found`), or a site signal in its rules (`site_signal.unknown`), is not in this workspace.",
);

export const listPersonasRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listPersonas",
    tags: TAGS,
    summary: "The personas you may see: your own and the shared ones",
    request: { query: pageQuerySchema.extend(archivedQuery) },
    responses: {
      200: json("A page of personas, by id.", personaPageSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { member, db } = await personasOf(c);
    const query = c.req.valid("query");
    const page = await visiblePersonas(db, member, query.after ?? null, wantsArchived(query));
    const names = await offerNames(
      db.forWorkspace(member.workspaceId),
      page.items.map((item) => item.persona.offerId),
    );
    const items = page.items.map(({ persona, scope }) =>
      personaSummary(
        persona,
        scope,
        persona.offerId === null ? null : (names.get(persona.offerId) ?? null),
        member.userId,
      ),
    );
    return c.json({ items, next: page.next }, 200);
  },
});

export const createPersonaRoute = defineRoute({
  idempotent: true,
  permission: PERSONAS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createPersona",
    tags: TAGS,
    summary: "Create a persona (its version 1), personal unless shared",
    request: {
      body: { required: true, content: { "application/json": { schema: createPersonaSchema } } },
    },
    responses: {
      201: json("The persona at version 1.", personaSchema),
      400: invalid,
      401: signedOut,
      403: errorResponse(`Missing \`${PERSONAS_UPDATE}\`.`),
      422: noOffer,
    },
  }),
  handler: async (c) => {
    const { member, db, runtime } = await personasOf(c);
    const { scope, ...content } = c.req.valid("json");
    const created = await createPersona({ db, newId: runtime.newId }, member, { content, scope });
    return c.json(personaView(created, member.userId), 201);
  },
});

export const getPersonaRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getPersona",
    tags: TAGS,
    summary: "A persona at its current (or a named) version",
    request: { params: personaParamsSchema, query: versionQuerySchema },
    responses: {
      200: json("The persona.", personaSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("No such persona or version that you may see."),
    },
  }),
  handler: async (c) => {
    const { member, db } = await personasOf(c);
    const definition = await personaDefinition(
      db,
      member,
      c.req.valid("param").id,
      c.req.valid("query").version,
    );
    return c.json(personaView(definition, member.userId), 200);
  },
});

export const savePersonaRoute = defineRoute({
  permission: PERSONAS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/{id}",
    operationId: "savePersonaVersion",
    tags: TAGS,
    summary: "Save a new version of a persona; saved versions never change",
    request: {
      params: personaParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: personaVersionInputSchema } },
      },
    },
    responses: {
      200: json("The persona at its new version.", personaSchema),
      400: invalid,
      401: signedOut,
      403: errorResponse(`Missing \`${PERSONAS_UPDATE}\`.`),
      404: errorResponse("No such persona that you may see."),
      409: errorResponse("Someone saved a newer version first (`persona.version_changed`)."),
      422: noOffer,
    },
  }),
  handler: async (c) => {
    const { member, db } = await personasOf(c);
    const { version, ...content } = c.req.valid("json");
    const saved = await savePersonaVersion(db, member, c.req.valid("param").id, {
      content,
      basedOn: version,
    });
    return c.json(personaView(saved, member.userId), 200);
  },
});
