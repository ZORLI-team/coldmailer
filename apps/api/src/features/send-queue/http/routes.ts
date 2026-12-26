/** The emails waiting to be sent, at `/v1/send-queue` (CR-202), and how long a batch would take (CR-203) and the schedule (CR-206); `resources.read`. */
import { itemsOf } from "../../../http/lists/index.ts";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { workerEnv } from "../../../config/index.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { sequencesOf } from "../../sequences/http/context.ts";
import { waitingEmails, type QueueContext } from "../waiting.ts";
import { estimate } from "../estimate.ts";
import { schedule } from "../schedule.ts";
import {
  estimateQuerySchema,
  estimateSchema,
  sendScheduleSchema,
  waitingEmailsSchema,
} from "./schemas.ts";

async function queueContextOf(c: Context<AppEnv>): Promise<QueueContext> {
  const { runtime, logger, workspaceId } = await sequencesOf(c);
  const coordinators = (await workerEnv()).MAILBOX_COORDINATOR;
  return { runtime, logger, workspaceId, coordinators };
}

export const listWaitingEmailsRoute = defineRoute({
  chooses: itemsOf(waitingEmailsSchema, "enrollmentId"),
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
      200: jsonResponse("The waiting emails.", waitingEmailsSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => c.json(await waitingEmails(await queueContextOf(c)), 200),
});

export const sendScheduleRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/schedule",
    operationId: "getSendSchedule",
    tags: ["sequences"],
    summary: "Everyone in a running sequence, with the emails that left and those to come",
    description:
      "One entry per person whose sequence still has emails to send. A time to come is a forecast: a due email's as " +
      "in the list of waiting emails, a later one's the earliest it may leave. People of a campaign that is a draft or paused are left out.",
    responses: {
      200: jsonResponse(
        "The schedule, those held first, then by when the next email goes.",
        sendScheduleSchema,
      ),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => c.json(await schedule(await queueContextOf(c)), 200),
});

export const estimateSendRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/estimate",
    operationId: "estimateSending",
    tags: ["sequences"],
    summary: "How long the first emails of a batch would take",
    description:
      "For people about to be approved into a campaign: when the first and the last of their first emails " +
      "should go, at its mailboxes' daily limits and behind the emails that wait already. A forecast; nothing is stored.",
    request: { query: estimateQuerySchema },
    responses: {
      200: jsonResponse("The estimate.", estimateSchema),
      400: errorResponse("The count or time zone is not valid."),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("No such campaign in this workspace."),
    },
  }),
  handler: async (c) => c.json(await estimate(await queueContextOf(c), c.req.valid("query")), 200),
});
