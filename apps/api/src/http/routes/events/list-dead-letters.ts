/**
 * `GET /v1/dead-letters`: the caller's workspace's dead letters, newest
 * first; unresolved (not replayed) by default.
 */
import { createRoute } from "@hono/zod-openapi";
import {
  and,
  createDatabase,
  deadLetters,
  desc,
  eq,
  isNotNull,
  isNull,
  lt,
  or,
  type ScopedRepository,
  type SelectOptions,
} from "@ce/db";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { callerOf } from "./caller.ts";
import { decodeCursor, pageOf } from "./cursor.ts";
import { EVENTS_READ } from "./list-events.ts";
import {
  DEAD_LETTER_ID_SEPARATOR,
  deadLetterId,
  deadLetterPageSchema,
  deadLetterQuerySchema,
  deadLetterRecord,
} from "./schemas.ts";

type DeadLetterQuery = ReturnType<typeof deadLetterQuerySchema.parse>;
type SQL = NonNullable<SelectOptions["where"]>;

const STATUS_FILTERS: Readonly<Record<DeadLetterQuery["status"], SQL | undefined>> = {
  unresolved: isNull(deadLetters.replayedAt),
  replayed: isNotNull(deadLetters.replayedAt),
  all: undefined,
};

/** After `(createdAt, eventId:handler)` in newest-first order. */
function after(cursor: string): SQL | undefined {
  const { createdAt, key } = decodeCursor(cursor);
  const split = key.indexOf(DEAD_LETTER_ID_SEPARATOR);
  const eventId = key.slice(0, split);
  const handler = key.slice(split + 1);
  return or(
    lt(deadLetters.createdAt, createdAt),
    and(
      eq(deadLetters.createdAt, createdAt),
      or(
        lt(deadLetters.eventId, eventId),
        and(eq(deadLetters.eventId, eventId), lt(deadLetters.handler, handler)),
      ),
    ),
  );
}

export async function listDeadLetters(repository: ScopedRepository, query: DeadLetterQuery) {
  const rows = await repository.select(deadLetters, {
    where: and(
      STATUS_FILTERS[query.status],
      query.cursor === undefined ? undefined : after(query.cursor),
    ),
    orderBy: [desc(deadLetters.createdAt), desc(deadLetters.eventId), desc(deadLetters.handler)],
    limit: query.limit + 1,
  });
  const page = pageOf(rows, query.limit, (row) => ({
    createdAt: row.createdAt,
    key: deadLetterId(row.eventId, row.handler),
  }));
  return { items: page.items.map(deadLetterRecord), nextCursor: page.nextCursor };
}

export const listDeadLettersRoute = defineRoute({
  permission: EVENTS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listDeadLetters",
    tags: ["events"],
    summary: "List the workspace's dead letters",
    request: { query: deadLetterQuerySchema },
    responses: {
      200: {
        description: "A page of dead letters, newest first.",
        content: { "application/json": { schema: deadLetterPageSchema } },
      },
      400: errorResponse("A filter or the cursor is invalid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `events.read` permission."),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const repository = createDatabase(c.env.DB).forWorkspace(caller.workspaceId);
    return c.json(await listDeadLetters(repository, c.req.valid("query")), 200);
  },
});
