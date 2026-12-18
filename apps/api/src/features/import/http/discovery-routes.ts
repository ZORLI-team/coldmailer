/**
 * Discovery providers (AC-F036-3): which ones the workspace may run
 * (turned on in the `discovery` settings and holding the workspace's own
 * key), saving or removing that key (`settings.update`, recent sign-in;
 * kept in the vault, answered only masked), and a search that answers
 * suggested companies, marking those the workspace has already
 * (`campaigns.launch`). Nothing found is saved until it is imported.
 */
import { createRoute } from "@hono/zod-openapi";
import { companies, inJsonList } from "@ce/db";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { slices } from "../chunks.ts";
import { discover, providerStates, removeKey, saveKey } from "../discovery/providers.ts";
import {
  discoveryOf,
  IMPORT_PROSPECTS,
  importsOf,
  SETTINGS_READ,
  SETTINGS_UPDATE,
} from "./context.ts";
import {
  providerKeySchema,
  providerListSchema,
  providerParamsSchema,
  searchAnswerSchema,
  searchInputSchema,
} from "./schemas.ts";

const TAGS = ["discovery"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const keyRefused = errorResponse(
  `Missing \`${SETTINGS_UPDATE}\`, or the sign-in is not recent enough.`,
);

export const listProvidersRoute = defineRoute({
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listDiscoveryProviders",
    tags: TAGS,
    summary: "The discovery providers, and whether this workspace may run each",
    responses: {
      200: json("Each provider: turned on or not, and its key masked.", providerListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${SETTINGS_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { account } = await discoveryOf(c);
    return c.json({ items: await providerStates(account) }, 200);
  },
});

export const saveProviderKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/{provider}/key",
    operationId: "saveDiscoveryKey",
    tags: TAGS,
    summary: "Save the workspace's own key for a discovery provider",
    request: {
      params: providerParamsSchema,
      body: { required: true, content: { "application/json": { schema: providerKeySchema } } },
    },
    responses: {
      200: json("The providers; the key is answered only masked.", providerListSchema),
      400: errorResponse("No key in the body."),
      401: errorResponse("Not signed in."),
      403: keyRefused,
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const { account, change } = await discoveryOf(c);
    await saveKey(account.vault, c.req.valid("param").provider, c.req.valid("json").key, change);
    return c.json({ items: await providerStates(account) }, 200);
  },
});

export const removeProviderKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/{provider}/key",
    operationId: "removeDiscoveryKey",
    tags: TAGS,
    summary: "Forget the workspace's key for a discovery provider; it stops running",
    request: { params: providerParamsSchema },
    responses: {
      200: json("The providers.", providerListSchema),
      401: errorResponse("Not signed in."),
      403: keyRefused,
    },
  }),
  handler: async (c) => {
    const { account, change } = await discoveryOf(c);
    await removeKey(account.vault, c.req.valid("param").provider, change);
    return c.json({ items: await providerStates(account) }, 200);
  },
});

export const searchRoute = defineRoute({
  permission: IMPORT_PROSPECTS,
  route: createRoute({
    method: "post",
    path: "/{provider}/search",
    operationId: "searchDiscovery",
    tags: TAGS,
    summary: "Suggested companies from a discovery provider; nothing is saved",
    request: {
      params: providerParamsSchema,
      body: { required: true, content: { "application/json": { schema: searchInputSchema } } },
    },
    responses: {
      200: json("The suggestions, one per domain.", searchAnswerSchema),
      400: errorResponse("No search words, or too many."),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${IMPORT_PROSPECTS}\`.`),
      409: errorResponse("The provider is off, or has no key (`discovery.not_enabled`)."),
      422: errorResponse("The provider refused the key (`discovery.key_refused`)."),
      502: errorResponse("The provider answered something unreadable (`discovery.bad_answer`)."),
      503: errorResponse("The provider is unreachable or busy (`discovery.unavailable`)."),
    },
  }),
  handler: async (c) => {
    const { account, member } = await discoveryOf(c);
    const { query, limit } = c.req.valid("json");
    const found = await discover(account, c.req.valid("param").provider, { text: query, limit });
    const { db } = await importsOf(c);
    const workspace = db.forWorkspace(member.workspaceId);
    const known = new Set<string>();
    for (const slice of slices(found.map((company) => company.domain))) {
      const rows = await workspace.select(companies, {
        where: inJsonList(companies.domain, slice),
        limit: slice.length,
      });
      for (const row of rows) known.add(row.domain);
    }
    const items = found.map((company) => ({ ...company, inWorkspace: known.has(company.domain) }));
    return c.json({ items }, 200);
  },
});
