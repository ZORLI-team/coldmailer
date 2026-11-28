/**
 * `POST /v1/companies/account-memory/reread` (CR-131): an Owner or Admin
 * re-reads the workspace's old account memory with today's rules, as the
 * provisioning backfill (T-078) is run: when a person asks, never on
 * deploy. It answers what changed, kind by kind; `next` continues through
 * old sent mail. Safe to run again: a second run changes nothing.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { rereadMemory } from "../reread.ts";
import { teamNamesOrNull } from "../teammates.ts";

export const ACCOUNT_REREAD = "settings.update";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";

const rereadInputSchema = z
  .strictObject({
    after: z
      .string()
      .regex(new RegExp(`^msg_${ULID}$`))
      .optional()
      .openapi({ description: "The `next` of the previous call; left out on the first." }),
  })
  .openapi("AccountMemoryRereadInput");

export const rereadResultSchema = z
  .object({
    priceLocks: z.number().int().openapi({
      description: "Price locks kept as promises, now terms of `price_lock_months` (CR-130).",
    }),
    introductionsDropped: z.number().int().openapi({
      description: "Colleagues named but not contacts yet who were members of your team, dropped.",
    }),
    suggested: z.number().int().openapi({
      description:
        "Commitments without figures found in old sent mail, waiting as suggestions for a person.",
    }),
    messagesRead: z.number().int().openapi({ description: "Sent messages read in this call." }),
    teamRead: z.boolean().openapi({
      description:
        "False when your team's names could not be read, so named colleagues were left as they are; run it again later.",
    }),
    next: z.string().nullable().openapi({
      description: "Send it as `after` to read more old sent mail; null when all of it is read.",
    }),
  })
  .openapi("AccountMemoryReread");

export const rereadRoute = defineRoute({
  permission: ACCOUNT_REREAD,
  route: createRoute({
    method: "post",
    path: "/account-memory/reread",
    operationId: "rereadAccountMemory",
    tags: ["companies"],
    summary: "Re-read old account memory with today's rules",
    description:
      "Price locks kept as promises become locked-price terms, colleagues named who are members of your team are dropped, and promises without a figure in old sent mail become suggestions to keep or dismiss. Safe to run again.",
    request: {
      body: { required: false, content: { "application/json": { schema: rereadInputSchema } } },
    },
    responses: {
      200: {
        description: "What changed, kind by kind.",
        content: { "application/json": { schema: rereadResultSchema } },
      },
      400: errorResponse("`after` is not a message id."),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${ACCOUNT_REREAD}\` (Owners and Admins).`),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const runtime = createEventRuntime(c.env);
    const logger = c.get("logger");
    const input = (c.req.valid("json") as z.infer<typeof rereadInputSchema> | undefined) ?? {};
    const result = await rereadMemory(
      {
        db: runtime.db,
        workspaceId: viewer.workspaceId,
        blobs: c.env.BLOBS,
        logger,
        team: () => teamNamesOrNull(viewer.workspaceId, logger),
      },
      { after: input.after },
    );
    return c.json(result, 200);
  },
});
