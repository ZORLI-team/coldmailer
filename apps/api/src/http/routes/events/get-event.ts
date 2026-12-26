/**
 * `GET /v1/events/{id}`: one event of the caller's workspace, what each
 * handler did with it (processed, dead-lettered, replayed), and the events it
 * caused directly, so a chain reads as a timeline. An event that left the
 * database (CR-231) is read from its file, with what it caused beside it there.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { EVENTS_PAGE_SIZE } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { isId } from "@ce/core/ids";
import { EVENTS_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../platform/responses.ts";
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
import { findArchived } from "../../../events/archive.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { callerOf } from "./caller.ts";
import { eventDetailSchema, eventRecord, handlerRuns } from "./schemas.ts";

export async function getEvent(repository: ScopedRepository, blobs: R2Bucket, id: string) {
  const [live] = await repository.select(outboxEvents, {
    where: eq(outboxEvents.id, id),
    limit: 1,
  });
  const archived = live === undefined ? await findArchived(blobs, repository, id) : null;
  const event = live ?? archived?.event;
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
  const caused = (archived?.beside ?? []).filter((row) => row.causationId === id);
  return {
    event: eventRecord(event),
    handlers: handlerRuns(processed, letters),
    followUps: [...caused, ...followUps].slice(0, EVENTS_PAGE_SIZE).map(eventRecord),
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
      200: jsonResponse("The event.", eventDetailSchema),
      400: errorResponse("The id is not an event id."),
      ...signInRefusals(EVENTS_READ),
      404: errorResponse("No such event in this workspace."),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const repository = createDatabase(c.env.DB).forWorkspace(caller.workspaceId);
    return c.json(await getEvent(repository, c.env.BLOBS, c.req.valid("param").id), 200);
  },
});
