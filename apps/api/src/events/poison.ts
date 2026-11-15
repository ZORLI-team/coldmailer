/**
 * Messages that cannot be read as a registered, valid event are poison
 * (AC-F005-3): they go straight to dead letters under the router's name,
 * keeping whatever ids could be read, and are never stored as content.
 */
import { toAppError } from "@ce/core/errors";
import { isId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { recordDeadLetter } from "./dead-letters.ts";
import type { EventRuntime } from "./runtime.ts";

/** The handler name dead letters carry when no handler got the message. */
export const ROUTER_HANDLER = "event_router";

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : null;
}

/** The correlation id a message carries, if it carries one. */
export function correlationOf(body: unknown): string | null {
  const value = field(body, "correlationId");
  return typeof value === "string" && value.length > 0 ? value : null;
}

export async function recordPoison(
  runtime: EventRuntime,
  message: { body: unknown; attempts: number },
  error: unknown,
  correlationId: string,
  logger: Logger,
): Promise<void> {
  const id = field(message.body, "id");
  const workspaceId = field(message.body, "workspaceId");
  const type = field(message.body, "type");
  await recordDeadLetter(
    runtime,
    {
      eventId: isId(id, "evt") ? id : runtime.newId("evt"),
      workspaceId: isId(workspaceId, "ws") ? workspaceId : null,
      eventType: typeof type === "string" ? type : null,
      event: null,
      handler: ROUTER_HANDLER,
      error: toAppError(error),
      attempts: message.attempts,
      correlationId,
    },
    logger,
  );
}
