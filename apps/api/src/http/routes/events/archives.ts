/**
 * `GET /v1/events/archives` and `GET /v1/events/archives/{id}` (CR-231): the
 * files of events that left the database after EVENT_LIVE_DAYS, newest
 * first, and the events in one of them, newest first, with the filters of
 * `GET /v1/events`. Its `cursor` is the id of the last event of the page.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { isId } from "@ce/core/ids";
import { EVENTS_READ } from "@ce/core/permissions";
import { createDatabase, eq, eventArchives, type ScopedRepository } from "@ce/db";
import { archivedEvents } from "../../../events/archive.ts";
import { LIST_ERRORS, listRead, readPage } from "../../lists/index.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { jsonResponse, signInRefusals } from "../platform/responses.ts";
import { callerOf } from "./caller.ts";
import { EVENT_EXPLORER_ERRORS } from "./errors.ts";
import { EVENT_ARCHIVES } from "./lists.ts";
import {
  archivedEventPageSchema,
  archivedEventQuerySchema,
  EVENT_ARCHIVE_FIELDS,
  eventArchiveListSchema,
  eventArchiveQuerySchema,
  eventArchiveRecord,
  eventRecord,
} from "./schemas.ts";

type ArchivedEventQuery = z.infer<typeof archivedEventQuerySchema>;

async function readArchive(
  repository: ScopedRepository,
  blobs: R2Bucket,
  id: string,
  { limit, cursor, type, subject, correlationId }: ArchivedEventQuery,
) {
  const [archive] = await repository.select(eventArchives, {
    where: eq(eventArchives.id, id),
    limit: 1,
  });
  if (archive === undefined) throw new AppError(EVENT_EXPLORER_ERRORS.archiveNotFound);
  const rows = (await archivedEvents(blobs, archive))
    .filter(
      (row) =>
        (type === undefined || row.type === type) &&
        (subject === undefined || row.subject === subject) &&
        (correlationId === undefined || row.correlationId === correlationId),
    )
    .reverse();
  const last = cursor === undefined ? -1 : rows.findIndex((row) => row.id === cursor);
  if (cursor !== undefined && last < 0)
    throw new AppError(LIST_ERRORS.cursorInvalid, { details: { field: "cursor" } });
  const page = rows.slice(last + 1, last + 1 + limit);
  const more = rows.length > last + 1 + limit;
  return {
    items: page.map(eventRecord),
    nextCursor: more ? (page.at(-1)?.id ?? null) : null,
  };
}

export const listEventArchivesRoute = defineRoute({
  permission: EVENTS_READ,
  route: createRoute({
    method: "get",
    path: "/archives",
    operationId: "listEventArchives",
    tags: ["events"],
    summary: "Files of older events that left the live event log",
    request: { query: eventArchiveQuerySchema },
    responses: {
      200: jsonResponse("A page of files, newest first.", eventArchiveListSchema),
      400: errorResponse("A filter or the cursor is invalid."),
      ...signInRefusals(EVENTS_READ),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const repository = createDatabase(c.env.DB).forWorkspace(caller.workspaceId);
    const read = listRead(EVENT_ARCHIVES, c.req.valid("query"), EVENT_ARCHIVE_FIELDS);
    const { rows, nextCursor } = await readPage(repository, eventArchives, read);
    return c.json({ items: read.trim(rows.map(eventArchiveRecord)), nextCursor }, 200);
  },
});

export const getEventArchiveRoute = defineRoute({
  permission: EVENTS_READ,
  route: createRoute({
    method: "get",
    path: "/archives/{id}",
    operationId: "getEventArchive",
    tags: ["events"],
    summary: "The events in one file of older events",
    request: {
      params: z.object({
        id: z
          .string()
          .refine((value) => isId(value, "cor"), "Not an archive id.")
          .openapi({
            param: { name: "id", in: "path" },
            example: "cor_01JC7Z8V5Q3W2E1R0T9Y8U7I6O",
          }),
      }),
      query: archivedEventQuerySchema,
    },
    responses: {
      200: jsonResponse("A page of its events, newest first.", archivedEventPageSchema),
      400: errorResponse("The id, a filter or the cursor is invalid."),
      ...signInRefusals(EVENTS_READ),
      404: errorResponse("No such file in this workspace (`event_archive.not_found`)."),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const repository = createDatabase(c.env.DB).forWorkspace(caller.workspaceId);
    const { id } = c.req.valid("param");
    return c.json(await readArchive(repository, c.env.BLOBS, id, c.req.valid("query")), 200);
  },
});
