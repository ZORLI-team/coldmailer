/**
 * `DELETE /v1/dead-letters/{id}` (CR-223): drops a dead letter nobody will
 * send again. A message that can no longer be read has nothing to replay,
 * so without this it stayed waiting, and in every alert's count, for good.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { DEAD_LETTERS_REPLAY } from "@ce/core/permissions";
import { dismissDeadLetter } from "../../../events/dead-letters.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { signInRefusals } from "../platform/responses.ts";
import { callerOf } from "./caller.ts";
import { deadLetterIdSchema } from "./replay-dead-letter.ts";

export const dismissDeadLetterRoute = defineRoute({
  permission: DEAD_LETTERS_REPLAY,
  route: createRoute({
    method: "delete",
    path: "/{id}",
    operationId: "dismissDeadLetter",
    tags: ["events"],
    summary: "Dismiss a dead letter: its event is not sent again",
    request: { params: z.object({ id: deadLetterIdSchema }) },
    responses: {
      204: { description: "The dead letter is gone; the audit log keeps what failed." },
      400: errorResponse("The id is not a dead letter id."),
      ...signInRefusals(DEAD_LETTERS_REPLAY),
      404: errorResponse("No such dead letter in this workspace."),
    },
  }),
  handler: async (c) => {
    const { workspaceId, userId } = await callerOf(c);
    const { eventId, handler } = c.req.valid("param").id;
    await dismissDeadLetter(createEventRuntime(c.env), {
      ...{ workspaceId, eventId, handler },
      ...{ correlationId: c.get("correlationId"), actor: userId },
    });
    return c.body(null, 204);
  },
});
