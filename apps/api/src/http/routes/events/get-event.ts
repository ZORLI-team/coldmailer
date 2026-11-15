/**
 * `GET /v1/events/{id}`: one event of the caller's workspace, what each
 * handler did with it (processed, dead-lettered, replayed), and the events it
 * caused directly, so a chain reads as a timeline.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { EVENTS_PAGE_SIZE } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { isId } from "@ce/core/ids";
import {
  and,
  asc,
  createDatabase,
  deadLetters,
  eq,
  outboxEvents,
  processedEvents,
  type ScopedRepository,
} from "@ce/db";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { callerOf } from "./caller.ts";
import { EVENTS_READ } from "./list-events.ts";
import { eventDetailSchema, eventRecord, handlerRuns } from "./schemas.ts";

export async function getEvent(repository: ScopedRepository, id: string) {
  const [event] = await repository.select(outboxEvents, {
    where: eq(outboxEvents.id, id),
    limit: 1,
  });
  if (event === undefined)
    throw new AppError(CORE_ERRORS.notFound, { details: { resource: "event" } });
  const [processed, letters, followUps] = await Promise.all([
    repository.select(processedEvents, { where: eq(processedEvents.eventId, id) }),
    repository.select(deadLetters, { where: eq(deadLetters.eventId, id) }),
    repository.select(outboxEvents, {
      where: and(
        eq(outboxEvents.correlationId, event.correlationId),
        eq(outboxEvents.causationId, id),
      ),
      orderBy: [asc(outboxEvents.createdAt), asc(outboxEvents.id)],
      limit: EVENTS_PAGE_SIZE,
    }),
  ]);
  return {
    event: eventRecord(event),
    handlers: handlerRuns(processed, letters),
    followUps: followUps.map(eventRecord),
  };
}

export const getEventRoute = defineRoute({
  permission: EVENTS_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getEvent",
    tags: ["events"],
    summary: "One event, its handlers and its follow-ups",
    request: {
      params: z.object({
        id: z
          .string()
          .refine((value) => isId(value, "evt"), "Not an event id.")
          .openapi({
            param: { name: "id", in: "path" },
            example: "evt_01JC7Z8V5Q3W2E1R0T9Y8U7I6O",
          }),
      }),
    },
    responses: {
      200: {
        description: "The event.",
        content: { "application/json": { schema: eventDetailSchema } },
      },
      400: errorResponse("The id is not an event id."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `events.read` permission."),
      404: errorResponse("No such event in this workspace."),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const repository = createDatabase(c.env.DB).forWorkspace(caller.workspaceId);
    return c.json(await getEvent(repository, c.req.valid("param").id), 200);
  },
});
