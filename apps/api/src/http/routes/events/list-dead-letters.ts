/**
 * `GET /v1/dead-letters`: the caller's workspace's dead letters, newest
 * first; unresolved (not replayed) by default.
 */
import { createRoute } from "@hono/zod-openapi";
import { createDatabase, deadLetters, type ScopedRepository } from "@ce/db";
import { EVENTS_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../platform/responses.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { callerOf } from "./caller.ts";
import {
  deadLetterPageSchema,
  deadLetterQuerySchema,
  deadLetterRecord,
  DEAD_LETTER_FIELDS,
} from "./schemas.ts";
import { listRead, readPage } from "../../lists/index.ts";
import { DEAD_LETTERS } from "./lists.ts";

async function listDeadLetters(
  repository: ScopedRepository,
  query: ReturnType<typeof deadLetterQuerySchema.parse>,
) {
  const read = listRead(DEAD_LETTERS, query, DEAD_LETTER_FIELDS);
  const { rows, ...next } = await readPage(repository, deadLetters, read);
  return { items: read.trim(rows.map(deadLetterRecord)), ...next };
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
      200: jsonResponse("A page of dead letters, newest first.", deadLetterPageSchema),
      400: errorResponse("A filter or the cursor is invalid."),
      ...signInRefusals(EVENTS_READ),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const repository = createDatabase(c.env.DB).forWorkspace(caller.workspaceId);
    return c.json(await listDeadLetters(repository, c.req.valid("query")), 200);
  },
});
