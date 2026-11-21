/**
 * Cloudflare DNS writes (AC-F022-4): save or forget the workspace's
 * Cloudflare API token (a secret, so with a recent sign-in), and write a
 * domain's missing SPF and DMARC records with it.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { forgetCloudflareToken, saveCloudflareToken } from "../cloudflare/token.ts";
import { writeRecords } from "../cloudflare/write.ts";
import { viewOne } from "../list.ts";
import { changeOf, domainsOf } from "./context.ts";
import { DOMAINS_UPDATE } from "./routes.ts";
import {
  cloudflareConnectionSchema,
  cloudflareTokenSchema,
  domainIdParamsSchema,
  writeRecordsSchema,
  writtenRecordsSchema,
} from "./schemas.ts";

const connection = (description: string) => ({
  description,
  content: { "application/json": { schema: cloudflareConnectionSchema } },
});
const stale = errorResponse("Missing `settings.update`, or the sign-in is not recent enough.");

export const saveCloudflareTokenRoute = defineRoute({
  permission: DOMAINS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/cloudflare-token",
    operationId: "saveCloudflareToken",
    tags: ["domains"],
    summary: "Save the Cloudflare API token that writes DNS records",
    description: "Tested against Cloudflare first; kept in the vault and shown only masked.",
    request: {
      body: { required: true, content: { "application/json": { schema: cloudflareTokenSchema } } },
    },
    responses: {
      200: connection("The token is saved."),
      401: errorResponse("Not signed in."),
      403: stale,
      422: errorResponse("Cloudflare refused the token."),
      502: errorResponse("Cloudflare did not answer."),
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) =>
    c.json(
      await saveCloudflareToken(domainsOf(c), c.req.valid("json").token, await changeOf(c)),
      200,
    ),
});

export const forgetCloudflareTokenRoute = defineRoute({
  permission: DOMAINS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/cloudflare-token",
    operationId: "forgetCloudflareToken",
    tags: ["domains"],
    summary: "Forget the Cloudflare API token",
    responses: {
      200: connection("No token is kept."),
      401: errorResponse("Not signed in."),
      403: stale,
    },
  }),
  handler: async (c) => c.json(await forgetCloudflareToken(domainsOf(c), await changeOf(c)), 200),
});

export const writeRecordsRoute = defineRoute({
  permission: DOMAINS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/records",
    operationId: "writeSendingDomainRecords",
    tags: ["domains"],
    summary: "Write a domain's missing SPF and DMARC records through Cloudflare",
    request: {
      params: domainIdParamsSchema,
      body: { required: true, content: { "application/json": { schema: writeRecordsSchema } } },
    },
    responses: {
      200: {
        description: "What was written, and the domain checked again.",
        content: { "application/json": { schema: writtenRecordsSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `settings.update` permission."),
      404: errorResponse("The workspace has no such domain."),
      409: errorResponse("No Cloudflare token is saved, or the record is not missing."),
      422: errorResponse("Cloudflare refused, holds no zone for the domain, or SPF is unknown."),
      502: errorResponse("Cloudflare did not answer."),
    },
  }),
  handler: async (c) => {
    const context = domainsOf(c);
    const change = await changeOf(c);
    const { id } = c.req.valid("param");
    const written = await writeRecords(context, id, c.req.valid("json").records, change);
    const domain = await viewOne(context, change.workspaceId, written.domain);
    return c.json({ domain, outcomes: written.outcomes }, 200);
  },
});
