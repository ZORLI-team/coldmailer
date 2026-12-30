/**
 * The do-not-contact list (AC-F042-3) and the prospect directory (CR-057).
 * Reading needs `resources.read`; importing and removing domains need
 * `campaigns.launch`, like filling the prospect list.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { prospectDirectory } from "../directory.ts";
import { domainOf, importDoNotContact, removeDoNotContact, suppressPerson } from "../dnc.ts";
import { DNC_DOMAINS } from "../store.ts";
import { CAMPAIGNS_LAUNCH, RESOURCES_READ } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  INVALID_BODY,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";

import { campaignContextOf } from "./context.ts";
import {
  directoryQuerySchema,
  directorySchema,
  dncImportResultSchema,
  dncImportSchema,
  dncPageSchema,
  dncParamsSchema,
  dncQuerySchema,
  personSuppressedSchema,
  removedSchema,
  suppressPersonSchema,
  DNC_FIELDS,
} from "./schemas.ts";
import { listRead, readPage } from "../../../http/lists/index.ts";
import { dncDomains } from "@ce/db";

const TAGS = ["do-not-contact"];

export const listDncRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/do-not-contact",
    operationId: "listDoNotContact",
    tags: TAGS,
    summary: "The workspace's do-not-contact domains, in domain order",
    request: { query: dncQuerySchema },
    responses: {
      200: jsonResponse("A page of domains.", dncPageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const read = listRead(DNC_DOMAINS, c.req.valid("query"), DNC_FIELDS);
    const { rows, ...next } = await readPage(
      runtime.db.forWorkspace(member.workspaceId),
      dncDomains,
      read,
    );
    const items = rows.map((row) => ({
      domain: row.domain,
      source: row.source,
      addedAt: row.createdAt,
    }));
    return c.json({ items: read.trim(items), ...next }, 200);
  },
});

export const importDncRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/do-not-contact/import",
    operationId: "importDoNotContact",
    tags: TAGS,
    summary: "Add do-not-contact domains from a CSV (such as a CRM's export)",
    request: { body: jsonBody(dncImportSchema) },
    responses: {
      200: jsonResponse(
        "How many were added, already listed or not a domain.",
        dncImportResultSchema,
      ),
      400: INVALID_BODY,
      ...signInRefusals(CAMPAIGNS_LAUNCH),
      422: errorResponse("The CSV cannot be read, or has more than IMPORT_ROWS_MAX lines."),
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const input = c.req.valid("json");
    const result = await importDoNotContact(runtime.db.forWorkspace(member.workspaceId), {
      csv: input.csv,
      source: input.source,
      userId: member.userId,
    });
    c.get("logger").info("do-not-contact domains imported", { added: result.added });
    return c.json(result, 200);
  },
});

export const suppressPersonRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/do-not-contact/addresses",
    operationId: "suppressPerson",
    tags: TAGS,
    summary: "Never email one address again, in every workspace; this cannot be undone",
    request: { body: jsonBody(suppressPersonSchema) },
    responses: {
      200: jsonResponse("The address is on the list.", personSuppressedSchema),
      400: INVALID_BODY,
      ...signInRefusals(CAMPAIGNS_LAUNCH),
    },
  }),
  handler: async (c) => {
    await suppressPerson(await campaignContextOf(c), c.req.valid("json").email);
    // The same answer when it was listed before: another workspace may have done it.
    return c.json({ suppressed: true as const }, 200);
  },
});

export const removeDncRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "delete",
    path: "/do-not-contact/{domain}",
    operationId: "removeDoNotContact",
    tags: TAGS,
    summary: "Take a domain off the do-not-contact list",
    request: { params: dncParamsSchema },
    responses: {
      200: jsonResponse("Whether it was listed.", removedSchema),
      ...signInRefusals(CAMPAIGNS_LAUNCH),
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const given = c.req.valid("param").domain;
    const domain = domainOf(given) ?? given.trim().toLowerCase();
    const removed = await removeDoNotContact(runtime.db.forWorkspace(member.workspaceId), domain);
    return c.json({ removed }, 200);
  },
});

export const directoryRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/directory",
    operationId: "getProspectDirectory",
    tags: ["campaigns"],
    summary: "Names of contacts and companies by id, and the campaign holding each company",
    request: { query: directoryQuerySchema },
    responses: {
      200: jsonResponse("The contacts and companies found.", directorySchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { runtime, member } = await campaignContextOf(c);
    const query = c.req.valid("query");
    const found = await prospectDirectory(runtime.db.forWorkspace(member.workspaceId), query);
    return c.json(found, 200);
  },
});
