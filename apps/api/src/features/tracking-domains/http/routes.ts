/**
 * The tracking domains API (F-045), registered at `/v1/tracking-domains`:
 * list the workspace's tracking domains with the CNAME to add, add one
 * (a custom hostname on the instance's Cloudflare for SaaS zone), change
 * where its root redirects, check it now, and remove it. Members may look
 * (`settings.read`); admins change (`settings.update`).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { addTrackingDomain, removeTrackingDomain, setWebsite } from "../changes.ts";
import { runCheck } from "../check.ts";
import { saasClient } from "../cloudflare/setup.ts";
import { listForWorkspace, viewOne } from "../list.ts";
import { requireTrackingDomain } from "../store.ts";
import { changeOf, trackingOf } from "./context.ts";
import {
  newTrackingDomainSchema,
  removedTrackingDomainSchema,
  trackingDomainAnswerSchema,
  trackingDomainChangesSchema,
  trackingDomainIdParamsSchema,
  trackingDomainListSchema,
} from "./schemas.ts";

export const TRACKING_DOMAINS_READ = "settings.read";
export const TRACKING_DOMAINS_UPDATE = "settings.update";

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const forbidden = errorResponse("Missing the `settings.update` permission.");
const cloudflareErrors = {
  409: errorResponse("Tracking domains are not set up on this instance."),
  422: errorResponse("Cloudflare refused the change."),
  502: errorResponse("Cloudflare did not answer."),
};

export const listTrackingDomainsRoute = defineRoute({
  permission: TRACKING_DOMAINS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listTrackingDomains",
    tags: ["tracking-domains"],
    summary: "List the workspace's tracking domains and the CNAME record each needs",
    responses: {
      200: json(
        "The domains by hostname, and whether the instance is set up.",
        trackingDomainListSchema,
      ),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `settings.read` permission."),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await changeOf(c);
    return c.json(await listForWorkspace(trackingOf(c), workspaceId), 200);
  },
});

export const addTrackingDomainRoute = defineRoute({
  permission: TRACKING_DOMAINS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "addTrackingDomain",
    tags: ["tracking-domains"],
    summary: "Add a tracking domain as a custom hostname",
    description:
      "Answers the CNAME record to add; the domain stays Pending until Cloudflare sees it.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: newTrackingDomainSchema } },
      },
    },
    responses: {
      201: json("The domain as Cloudflare first saw it.", trackingDomainAnswerSchema),
      400: errorResponse("Not a hostname, or the website is not an https address."),
      401: errorResponse("Not signed in."),
      403: forbidden,
      409: errorResponse("Not set up on this instance, or the hostname is already added."),
      422: errorResponse(
        "The workspace holds the most tracking domains it may, or Cloudflare refused.",
      ),
      502: cloudflareErrors[502],
    },
  }),
  handler: async (c) => {
    const context = trackingOf(c);
    const row = await addTrackingDomain(context, c.req.valid("json"), await changeOf(c));
    return c.json({ domain: await viewOne(context, row) }, 201);
  },
});

export const updateTrackingDomainRoute = defineRoute({
  permission: TRACKING_DOMAINS_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{id}",
    operationId: "updateTrackingDomain",
    tags: ["tracking-domains"],
    summary: "Change where the tracking domain's root path redirects",
    request: {
      params: trackingDomainIdParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: trackingDomainChangesSchema } },
      },
    },
    responses: {
      200: json("The domain as changed.", trackingDomainAnswerSchema),
      400: errorResponse("The website is not an https address."),
      401: errorResponse("Not signed in."),
      403: forbidden,
      404: errorResponse("The workspace has no such tracking domain."),
    },
  }),
  handler: async (c) => {
    const context = trackingOf(c);
    const { id } = c.req.valid("param");
    const row = await setWebsite(context, id, c.req.valid("json").websiteUrl, await changeOf(c));
    return c.json({ domain: await viewOne(context, row) }, 200);
  },
});

export const checkTrackingDomainRoute = defineRoute({
  permission: TRACKING_DOMAINS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/check",
    operationId: "checkTrackingDomain",
    tags: ["tracking-domains"],
    summary: "Check the tracking domain's CNAME and certificate now",
    request: { params: trackingDomainIdParamsSchema },
    responses: {
      200: json("The domain after the check.", trackingDomainAnswerSchema),
      401: errorResponse("Not signed in."),
      403: forbidden,
      404: errorResponse("The workspace has no such tracking domain."),
      ...cloudflareErrors,
    },
  }),
  handler: async (c) => {
    const context = trackingOf(c);
    const change = await changeOf(c);
    const found = await requireTrackingDomain(
      context.runtime.db,
      change.workspaceId,
      c.req.valid("param").id,
    );
    const { client } = await saasClient(context);
    const row = await runCheck(context, client, found, "on_demand", change);
    return c.json({ domain: await viewOne(context, row) }, 200);
  },
});

export const removeTrackingDomainRoute = defineRoute({
  permission: TRACKING_DOMAINS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}",
    operationId: "removeTrackingDomain",
    tags: ["tracking-domains"],
    summary: "Remove a tracking domain and its custom hostname",
    description:
      "Opens and clicks already sent through it stop working. Unsubscribe links sent through a domain that was active keep working for TRACKING_DOMAIN_REMOVED_KEEP_DAYS.",
    request: { params: trackingDomainIdParamsSchema },
    responses: {
      200: json("The domain is removed.", removedTrackingDomainSchema),
      401: errorResponse("Not signed in."),
      403: forbidden,
      404: errorResponse("The workspace has no such tracking domain."),
      ...cloudflareErrors,
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    await removeTrackingDomain(trackingOf(c), id, await changeOf(c));
    return c.json({ removed: { id } }, 200);
  },
});
