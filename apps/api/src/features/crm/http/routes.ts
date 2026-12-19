/**
 * The CRMs (AC-F048-4), registered at `/v1/crm`: which ones the workspace
 * uses (turned on in the `crm` settings and holding the workspace's own
 * key), saving or removing that key (`settings.update`, recent sign-in;
 * kept in the vault, answered only masked), and importing the CRM's
 * do-not-contact domains (`campaigns.launch`).
 */
import { createRoute } from "@hono/zod-openapi";
import type { ApiRoute } from "../../../http/registry.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { importCrmDoNotContact } from "../dnc.ts";
import { crmStates, removeCrmKey, saveCrmKey } from "../providers.ts";
import { CAMPAIGNS_LAUNCH, crmOf, SETTINGS_READ, SETTINGS_UPDATE } from "./context.ts";
import { crmDncResultSchema, crmKeySchema, crmListSchema, crmParamsSchema } from "./schemas.ts";

const TAGS = ["crm"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const keyRefused = errorResponse(
  `Missing \`${SETTINGS_UPDATE}\`, or the sign-in is not recent enough.`,
);

export const listCrmRoute = defineRoute({
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listCrms",
    tags: TAGS,
    summary: "The CRMs, and whether this workspace syncs interested replies to each",
    responses: {
      200: json("Each CRM: turned on or not, and its key masked.", crmListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${SETTINGS_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { account } = await crmOf(c);
    return c.json({ items: await crmStates(account) }, 200);
  },
});

export const saveCrmKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/{provider}/key",
    operationId: "saveCrmKey",
    tags: TAGS,
    summary: "Save the workspace's own key for a CRM (for HubSpot, a private app token)",
    request: {
      params: crmParamsSchema,
      body: { required: true, content: { "application/json": { schema: crmKeySchema } } },
    },
    responses: {
      200: json("The CRMs; the key is answered only masked.", crmListSchema),
      400: errorResponse("No key in the body."),
      401: errorResponse("Not signed in."),
      403: keyRefused,
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const { account, change } = await crmOf(c);
    await saveCrmKey(account.vault, c.req.valid("param").provider, c.req.valid("json").key, change);
    return c.json({ items: await crmStates(account) }, 200);
  },
});

export const removeCrmKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/{provider}/key",
    operationId: "removeCrmKey",
    tags: TAGS,
    summary: "Forget the workspace's key for a CRM; nothing more is synced to it",
    request: { params: crmParamsSchema },
    responses: {
      200: json("The CRMs.", crmListSchema),
      401: errorResponse("Not signed in."),
      403: keyRefused,
    },
  }),
  handler: async (c) => {
    const { account, change } = await crmOf(c);
    await removeCrmKey(account.vault, c.req.valid("param").provider, change);
    return c.json({ items: await crmStates(account) }, 200);
  },
});

export const importCrmDncRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/{provider}/do-not-contact/import",
    operationId: "importCrmDoNotContact",
    tags: TAGS,
    summary: "Add the CRM's opportunity and customer domains to the do-not-contact list",
    request: { params: crmParamsSchema },
    responses: {
      200: json("How many were added, already listed or not a domain.", crmDncResultSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${CAMPAIGNS_LAUNCH}\`.`),
      409: errorResponse("The CRM is off, or has no key (`crm.not_enabled`)."),
      422: errorResponse("The CRM refused the key (`crm.key_refused`)."),
      502: errorResponse("The CRM answered something unreadable (`crm.bad_answer`)."),
      503: errorResponse("The CRM is unreachable or busy (`crm.unavailable`)."),
    },
  }),
  handler: async (c) => {
    const { account, member, db } = await crmOf(c);
    const result = await importCrmDoNotContact(account, db.forWorkspace(member.workspaceId), {
      provider: c.req.valid("param").provider,
      userId: member.userId,
    });
    c.get("logger").info("do-not-contact domains imported from a CRM", {
      added: result.added,
      truncated: result.truncated,
    });
    return c.json(result, 200);
  },
});

export const crmRoutes: readonly ApiRoute[] = [
  listCrmRoute,
  saveCrmKeyRoute,
  removeCrmKeyRoute,
  importCrmDncRoute,
];
