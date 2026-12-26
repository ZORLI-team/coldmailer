/**
 * `POST /v1/dead-letters/{id}/replay`: sends a dead letter's event again with
 * its original id (AC-F005-4, through the event bus's `replayDeadLetter`).
 * Handlers that already processed it skip it; the failed one runs again. The
 * replay carries the request's correlation id and the caller as its actor.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { isId } from "@ce/core/ids";
import { DEAD_LETTERS_REPLAY } from "@ce/core/permissions";
import { signInRefusals } from "../platform/responses.ts";
import { and, deadLetters, eq } from "@ce/db";
import { createEventRuntime } from "../../../events/runtime.ts";
import { replayDeadLetter } from "../../../events/dead-letters.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { callerOf } from "./caller.ts";
import { EVENT_EXPLORER_ERRORS } from "./errors.ts";
import { deadLetterRecord, deadLetterSchema } from "./schemas.ts";
import { DEAD_LETTER_ID_SEPARATOR } from "./lists.ts";

const HANDLER_NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;

export const deadLetterIdSchema = z
  .string()
  .transform((value, context) => {
    const split = value.indexOf(DEAD_LETTER_ID_SEPARATOR);
    const eventId = value.slice(0, split);
    const handler = value.slice(split + 1);
    if (split < 0 || !isId(eventId, "evt") || !HANDLER_NAME.test(handler)) {
      context.addIssue({ code: "custom", message: "Not a dead letter id." });
      return z.NEVER;
    }
    return { eventId, handler };
  })
  .openapi({
    param: { name: "id", in: "path" },
    description: "`<event id>:<handler>`, as listed.",
    type: "string",
  });

export const replayDeadLetterRoute = defineRoute({
  permission: DEAD_LETTERS_REPLAY,
  route: createRoute({
    method: "post",
    path: "/{id}/replay",
    operationId: "replayDeadLetter",
    tags: ["events"],
    summary: "Replay a dead letter",
    request: { params: z.object({ id: deadLetterIdSchema }) },
    responses: {
      202: {
        description: "The event was sent again; the dead letter is marked replayed.",
        content: { "application/json": { schema: z.object({ deadLetter: deadLetterSchema }) } },
      },
      400: errorResponse("The id is not a dead letter id."),
      ...signInRefusals(DEAD_LETTERS_REPLAY),
      404: errorResponse("No such dead letter in this workspace."),
      409: errorResponse("Already replayed, or there is no readable event to send."),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const { eventId, handler } = c.req.valid("param").id;
    const runtime = createEventRuntime(c.env);
    const repository = runtime.db.forWorkspace(caller.workspaceId);
    const where = and(eq(deadLetters.eventId, eventId), eq(deadLetters.handler, handler));
    const [letter] = await repository.select(deadLetters, { where, limit: 1 });
    if (letter === undefined)
      throw new AppError(CORE_ERRORS.notFound, { details: { resource: "dead_letter" } });
    if (letter.replayedAt !== null) throw new AppError(EVENT_EXPLORER_ERRORS.alreadyReplayed);
    await replayDeadLetter(
      runtime,
      {
        workspaceId: caller.workspaceId,
        eventId,
        handler,
        correlationId: c.get("correlationId"),
        actor: caller.userId,
      },
      c.get("logger"),
    );
    const [replayed = letter] = await repository.select(deadLetters, { where, limit: 1 });
    return c.json({ deadLetter: deadLetterRecord(replayed) }, 202);
  },
});
