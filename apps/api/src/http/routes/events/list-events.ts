/**
 * `GET /v1/events` (AC-F006-2): the caller's workspace's events, newest
 * first, filtered by correlation id, subject id, type and time. Reads use the
 * `outbox_events_workspace_created` index (and `..._correlation` for a chain).
 */
import { createRoute } from "@hono/zod-openapi";
import { EVENT_LIVE_DAYS } from "@ce/core/constants";
import { createDatabase, outboxEvents, type ScopedRepository } from "@ce/db";
import { EVENTS_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../platform/responses.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { callerOf } from "./caller.ts";
import { eventPageSchema, eventQuerySchema, eventRecord, EVENT_FIELDS } from "./schemas.ts";
import { listRead, readPage } from "../../lists/index.ts";
import { EVENTS } from "./lists.ts";

async function listEvents(
  repository: ScopedRepository,
  query: ReturnType<typeof eventQuerySchema.parse>,
) {
  const read = listRead(EVENTS, query, EVENT_FIELDS);
  const { rows, ...next } = await readPage(repository, outboxEvents, read);
  return { items: read.trim(rows.map(eventRecord)), ...next };
}

export const listEventsRoute = defineRoute({
  permission: EVENTS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listEvents",
    tags: ["events"],
    summary: "Search the workspace's events",
    description: `The last ${String(EVENT_LIVE_DAYS)} days. Older events are in files: see \`listEventArchives\`.`,
    request: { query: eventQuerySchema },
    responses: {
      200: jsonResponse("A page of events, newest first.", eventPageSchema),
      400: errorResponse("A filter or the cursor is invalid."),
      ...signInRefusals(EVENTS_READ),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const repository = createDatabase(c.env.DB).forWorkspace(caller.workspaceId);
    return c.json(await listEvents(repository, c.req.valid("query")), 200);
  },
});
