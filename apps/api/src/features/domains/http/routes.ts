/**
 * The sending domains API (F-022), registered at `/v1/domains`: list the
 * workspace's domains with their checks and the records to add, add one
 * (checked at once), name its DKIM selector, check it on demand, and remove
 * it. Members may look (`settings.read`); admins change (`settings.update`).
 */
import { itemsOf } from "../../../http/lists/index.ts";
import { createRoute } from "@hono/zod-openapi";
import { SETTINGS_READ, SETTINGS_UPDATE } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  missingPermission,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { addDomain, removeDomain, setSelector } from "../changes.ts";
import { listForWorkspace, viewOne } from "../list.ts";
import { runCheck } from "../run-check.ts";
import { requireDomain } from "../store.ts";
import { changeOf, domainsOf } from "./context.ts";
import {
  domainAnswerSchema,
  domainChangesSchema,
  domainIdParamsSchema,
  domainListSchema,
  newDomainSchema,
  removedDomainSchema,
} from "./schemas.ts";

const forbidden = missingPermission(SETTINGS_UPDATE);

export const listDomainsRoute = defineRoute({
  chooses: itemsOf(domainListSchema),
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listSendingDomains",
    tags: ["domains"],
    summary: "List the workspace's sending domains and their DNS checks",
    responses: {
      200: jsonResponse(
        "The domains by name, with each record's result and fix.",
        domainListSchema,
      ),
      ...signInRefusals(SETTINGS_READ),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await changeOf(c);
    return c.json(await listForWorkspace(domainsOf(c), workspaceId), 200);
  },
});

export const addDomainRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "addSendingDomain",
    tags: ["domains"],
    summary: "Add a sending domain and check its DNS records",
    request: {
      body: jsonBody(newDomainSchema),
    },
    responses: {
      201: jsonResponse("The domain after its first check.", domainAnswerSchema),
      400: errorResponse("Not a domain, or not a DKIM selector."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      409: errorResponse("The domain is already added."),
      422: errorResponse("The workspace holds the most sending domains it may."),
    },
  }),
  handler: async (c) => {
    const context = domainsOf(c);
    const change = await changeOf(c);
    const row = await addDomain(context, c.req.valid("json"), change);
    return c.json({ domain: await viewOne(context, change.workspaceId, row) }, 201);
  },
});

export const updateDomainRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{id}",
    operationId: "updateSendingDomain",
    tags: ["domains"],
    summary: "Name the DKIM selector to check, then check again",
    request: {
      params: domainIdParamsSchema,
      body: jsonBody(domainChangesSchema),
    },
    responses: {
      200: jsonResponse("The domain after the check.", domainAnswerSchema),
      400: errorResponse("Not a DKIM selector."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: errorResponse("The workspace has no such domain."),
    },
  }),
  handler: async (c) => {
    const context = domainsOf(c);
    const change = await changeOf(c);
    const { id } = c.req.valid("param");
    const row = await setSelector(context, id, c.req.valid("json").dkimSelector, change);
    return c.json({ domain: await viewOne(context, change.workspaceId, row) }, 200);
  },
});

export const checkDomainRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/check",
    operationId: "checkSendingDomain",
    tags: ["domains"],
    summary: "Check a sending domain's MX, SPF, DKIM and DMARC records now",
    request: { params: domainIdParamsSchema },
    responses: {
      200: jsonResponse("The domain after the check.", domainAnswerSchema),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: errorResponse("The workspace has no such domain."),
    },
  }),
  handler: async (c) => {
    const context = domainsOf(c);
    const change = await changeOf(c);
    const found = await requireDomain(
      context.runtime.db,
      change.workspaceId,
      c.req.valid("param").id,
    );
    const row = await runCheck(context, found, "on_demand", change);
    return c.json({ domain: await viewOne(context, change.workspaceId, row) }, 200);
  },
});

export const removeDomainRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}",
    operationId: "removeSendingDomain",
    tags: ["domains"],
    summary: "Remove a sending domain",
    description: "Its mailboxes stop sending, replies included, until the domain is added again.",
    request: { params: domainIdParamsSchema },
    responses: {
      200: jsonResponse("The domain is removed.", removedDomainSchema),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: errorResponse("The workspace has no such domain."),
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    await removeDomain(domainsOf(c), id, await changeOf(c));
    return c.json({ removed: { id } }, 200);
  },
});
