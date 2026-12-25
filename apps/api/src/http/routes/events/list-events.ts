/**
 * `GET /v1/events` (AC-F006-2): the caller's workspace's events, newest
 * first, filtered by correlation id, subject id, type and time. Reads use the
 * `outbox_events_workspace_created` index (and `..._correlation` for a chain).
 */
import { createRoute } from "@hono/zod-openapi";
import {
  and,
  createDatabase,
  desc,
  eq,
  gte,
  lt,
  or,
  outboxEvents,
  type ScopedRepository,
  type SelectOptions,
} from "@ce/db";
import { EVENTS_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../platform/responses.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { callerOf } from "./caller.ts";
import { decodeCursor, pageOf } from "./cursor.ts";
import { eventPageSchema, eventQuerySchema, eventRecord } from "./schemas.ts";

type EventQuery = ReturnType<typeof eventQuerySchema.parse>;
type SQL = NonNullable<SelectOptions["where"]>;

function filtersOf(query: EventQuery): SQL[] {
  const filters: (SQL | undefined)[] = [
    query.correlationId === undefined
      ? undefined
      : eq(outboxEvents.correlationId, query.correlationId),
    query.subject === undefined ? undefined : eq(outboxEvents.subject, query.subject),
    query.type === undefined ? undefined : eq(outboxEvents.type, query.type),
    query.since === undefined ? undefined : gte(outboxEvents.createdAt, Date.parse(query.since)),
    query.until === undefined ? undefined : lt(outboxEvents.createdAt, Date.parse(query.until)),
  ];
  if (query.before !== undefined) {
    const { createdAt, key } = decodeCursor(query.before);
    filters.push(
      or(
        lt(outboxEvents.createdAt, createdAt),
        and(eq(outboxEvents.createdAt, createdAt), lt(outboxEvents.id, key)),
      ),
    );
  }
  return filters.filter((filter) => filter !== undefined);
}

export async function listEvents(repository: ScopedRepository, query: EventQuery) {
  const rows = await repository.select(outboxEvents, {
    where: and(...filtersOf(query)),
    orderBy: [desc(outboxEvents.createdAt), desc(outboxEvents.id)],
    limit: query.limit + 1,
  });
  const page = pageOf(rows, query.limit, (row) => ({ createdAt: row.createdAt, key: row.id }));
  return { items: page.items.map(eventRecord), next: page.next };
}

export const listEventsRoute = defineRoute({
  permission: EVENTS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listEvents",
    tags: ["events"],
    summary: "Search the workspace's events",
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
