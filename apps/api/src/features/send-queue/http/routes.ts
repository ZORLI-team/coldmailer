/** The emails waiting to be sent, at `/v1/send-queue` (CR-202; `resources.read`). */
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { workerEnv } from "../../../config/index.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { sequencesOf } from "../../sequences/http/context.ts";
import { waitingEmails, type QueueContext } from "../waiting.ts";
import { waitingEmailsSchema } from "./schemas.ts";

const RESOURCES_READ = "resources.read";

async function queueContextOf(c: Context<AppEnv>): Promise<QueueContext> {
  const { runtime, logger, workspaceId } = await sequencesOf(c);
  const coordinators = (await workerEnv()).MAILBOX_COORDINATOR;
  return { runtime, logger, workspaceId, coordinators };
}

export const listWaitingEmailsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listWaitingEmails",
    tags: ["sequences"],
    summary: "Sequence emails that are due and not sent yet, soonest first",
    description:
      "Each with what it waits for and about when it should go. The times are a forecast: replies and new " +
      "follow-ups go first and move them later. People of a campaign that is a draft or paused are left out.",
    responses: {
      200: {
        description: "The waiting emails.",
        content: { "application/json": { schema: waitingEmailsSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
    },
  }),
  handler: async (c) => c.json(await waitingEmails(await queueContextOf(c)), 200),
});
