/**
 * Cloudflare DNS writes (AC-F022-4): save or forget the workspace's
 * Cloudflare API token (a secret, so with a recent sign-in), and write a
 * domain's missing SPF and DMARC records with it.
 */
import { createRoute } from "@hono/zod-openapi";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { forgetCloudflareToken, saveCloudflareToken } from "../cloudflare/token.ts";
import { writeRecords } from "../cloudflare/write.ts";
import { viewOne } from "../list.ts";
import { changeOf, domainsOf } from "./context.ts";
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
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/cloudflare-token",
    operationId: "saveCloudflareToken",
    tags: ["domains"],
    summary: "Save the Cloudflare API token that writes DNS records",
    description: "Tested against Cloudflare first; kept in the vault and shown only masked.",
    request: {
      body: jsonBody(cloudflareTokenSchema),
    },
    responses: {
      200: connection("The token is saved."),
      401: NOT_SIGNED_IN,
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
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/cloudflare-token",
    operationId: "forgetCloudflareToken",
    tags: ["domains"],
    summary: "Forget the Cloudflare API token",
    responses: {
      200: connection("No token is kept."),
      401: NOT_SIGNED_IN,
      403: stale,
    },
  }),
  handler: async (c) => c.json(await forgetCloudflareToken(domainsOf(c), await changeOf(c)), 200),
});

export const writeRecordsRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/records",
    operationId: "writeSendingDomainRecords",
    tags: ["domains"],
    summary: "Write a domain's missing SPF and DMARC records through Cloudflare",
    request: {
      params: domainIdParamsSchema,
      body: jsonBody(writeRecordsSchema),
    },
    responses: {
      200: jsonResponse("What was written, and the domain checked again.", writtenRecordsSchema),
      ...signInRefusals(SETTINGS_UPDATE),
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
