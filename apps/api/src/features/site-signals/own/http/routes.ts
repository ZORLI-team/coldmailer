/**
 * The site signals a workspace defines for its own product (CR-180), under
 * `/v1/site-signals`: list, define, change and remove them, try one before
 * saving it, and check the companies researched before it existed.
 * Reading needs `resources.read`; the rest `offers.update`, as personas do.
 */
import { itemsOf } from "../../../../http/lists/index.ts";
import { createRoute, type z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  INVALID_BODY,
  missingPermission,
  signInRefusals,
} from "../../../../http/routes/platform/responses.ts";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { defineRoute, type ApiRoute } from "../../../../http/registry.ts";
import { errorResponse } from "../../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../../http/types.ts";
import { signedInUser } from "../../../../platform/ownership/http/viewer.ts";
import { r2PageCache } from "../../../../workflows/research/fetch/cache.ts";
import {
  archiveOwnSignal,
  checkedTerms,
  createOwnSignal,
  ownSignalOf,
  ownSignalsOf,
  updateOwnSignal,
  type OwnSignalRow,
} from "../store.ts";
import { checkStoredPages, tryOwnSignal } from "../stored-pages.ts";
import {
  checkedSchema,
  checkInputSchema,
  ownSignalChangeSchema,
  ownSignalInputSchema,
  ownSignalPageSchema,
  ownSignalParamsSchema,
  ownSignalSchema,
  ownSignalTermsSchema,
  triedSchema,
} from "./schemas.ts";

const TAGS = ["site signals"];
const forbidden = missingPermission(OFFERS_UPDATE);
const missing = errorResponse("No such signal in this workspace (`site_signal.not_found`).");
const nameTaken = errorResponse("Another signal has this name (`site_signal.name_taken`).");
const badTerms = errorResponse(
  "Nothing to look for, too much, or an address that is not a domain alone (`site_signal.invalid_terms`).",
);

async function contextOf(c: Context<AppEnv>) {
  const { workspaceId, userId } = await signedInUser(c);
  const { db, now } = createEventRuntime(c.env);
  return { repository: db.forWorkspace(workspaceId), actor: userId, now };
}

function view(row: OwnSignalRow): z.infer<typeof ownSignalSchema> {
  const { id, name, words, addresses, inFirstEmails, version, changedBy, updatedAt } = row;
  return { id, name, words, addresses, inFirstEmails, version, changedBy, changedAt: updatedAt };
}

const listRoute = defineRoute({
  chooses: itemsOf(ownSignalPageSchema),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listSiteSignals",
    tags: TAGS,
    summary: "List the site signals the workspace defined for its own product",
    description:
      "Each has a name and the words or addresses research looks for on a company's own pages. Personas and the companies list use them by id, beside the built-in ones.",
    responses: {
      200: jsonResponse("The signals in use, oldest first.", ownSignalPageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { repository } = await contextOf(c);
    return c.json({ items: (await ownSignalsOf(repository)).map(view), next: null }, 200);
  },
});

const createSignalRoute = defineRoute({
  idempotent: true,
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createSiteSignal",
    tags: TAGS,
    summary: "Define a site signal: its name and the words or addresses to look for",
    description:
      "Research looks for it from its next run. Companies already researched are not checked for it until then, or until their stored pages are checked; no persona turns away a company that was not checked.",
    request: { body: jsonBody(ownSignalInputSchema) },
    responses: {
      201: jsonResponse("The signal.", ownSignalSchema),
      400: errorResponse("A field is missing, too short or too long."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      409: nameTaken,
      422: errorResponse(
        "Nothing or too much to look for, an address that is not a domain, or OWN_SIGNALS_MAX reached (`site_signal.invalid_terms`, `site_signal.too_many`).",
      ),
    },
  }),
  handler: async (c) =>
    c.json(view(await createOwnSignal(await contextOf(c), c.req.valid("json"))), 201),
});

const updateRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{signalId}",
    operationId: "updateSiteSignal",
    tags: TAGS,
    summary: "Change a site signal's name, what it looks for, or whether first emails may cite it",
    description:
      "A change to its words or addresses makes a new version: companies are not checked for it until their next research or a check of stored pages.",
    request: { params: ownSignalParamsSchema, body: jsonBody(ownSignalChangeSchema) },
    responses: {
      200: jsonResponse("The signal.", ownSignalSchema),
      400: errorResponse("A field is too short or too long."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
      409: nameTaken,
      422: badTerms,
    },
  }),
  handler: async (c) => {
    const { signalId } = c.req.valid("param");
    const row = await updateOwnSignal(await contextOf(c), signalId, c.req.valid("json"));
    return c.json(view(row), 200);
  },
});

const archiveRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{signalId}/archive",
    operationId: "archiveSiteSignal",
    tags: TAGS,
    summary: "Remove a site signal: research stops looking for it; what it saw is kept",
    request: { params: ownSignalParamsSchema },
    responses: {
      200: jsonResponse("The signal removed.", ownSignalSchema),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
      409: errorResponse("A persona in use has a rule on it (`site_signal.in_use`)."),
    },
  }),
  handler: async (c) =>
    c.json(view(await archiveOwnSignal(await contextOf(c), c.req.valid("param").signalId)), 200),
});

const tryRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/try",
    operationId: "trySiteSignal",
    tags: TAGS,
    summary: "Try words and addresses on the newest researched companies, with what matched",
    description:
      "Reads the pages research stored for OWN_SIGNAL_COMPANIES_PER_CHECK companies at most. Saves nothing, asks no website and costs no credits.",
    request: { body: jsonBody(ownSignalTermsSchema) },
    responses: {
      200: jsonResponse("The companies that match.", triedSchema),
      400: errorResponse("A word or address is too short or too long."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      422: badTerms,
    },
  }),
  handler: async (c) => {
    const { repository, now } = await contextOf(c);
    const terms = checkedTerms(c.req.valid("json"));
    return c.json(await tryOwnSignal(repository, r2PageCache(c.env.BLOBS, now), terms), 200);
  },
});

const checkRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{signalId}/check",
    operationId: "checkSiteSignal",
    tags: TAGS,
    summary: "Check the stored pages of companies not checked for a site signal yet",
    description:
      "Looks at OWN_SIGNAL_COMPANIES_PER_CHECK companies a call, newest first; call again with `next` as `before` until it is null. Asks no website and costs no credits. Fit scores stay as they are until a company's next research.",
    request: { params: ownSignalParamsSchema, body: jsonBody(checkInputSchema) },
    responses: {
      200: jsonResponse("What this call looked at.", checkedSchema),
      400: INVALID_BODY,
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
    },
  }),
  handler: async (c) => {
    const { repository, now } = await contextOf(c);
    const row = await ownSignalOf(repository, c.req.valid("param").signalId);
    const { before } = c.req.valid("json");
    const cache = r2PageCache(c.env.BLOBS, now);
    return c.json(await checkStoredPages(repository, cache, row, before ?? null, now()), 200);
  },
});

export const ownSignalRoutes: readonly ApiRoute[] = [
  listRoute,
  createSignalRoute,
  tryRoute,
  updateRoute,
  archiveRoute,
  checkRoute,
];
