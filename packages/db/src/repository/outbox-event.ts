/**
 * What `uow.emit(event)` accepts: the event envelope's stored fields
 * (docs/ARCHITECTURE.md, Events). The catalog check (registered type, payload
 * schema) is plugged in through `validateEvent` by the event bus.
 */
import { idSchema } from "@ce/core/ids";
import { z } from "zod";

const occurredAt = z.union([
  z.number().int().nonnegative(),
  z.iso.datetime({ offset: true }).transform((value) => Date.parse(value)),
]);

export const outboxEventSchema = z.object({
  id: idSchema("evt"),
  type: z.string().regex(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
  version: z.number().int().positive(),
  occurredAt,
  workspaceId: idSchema("ws").nullable(),
  subject: z.string().min(1).nullish(),
  actor: z.string().min(1).nullish(),
  correlationId: z.string().min(1),
  causationId: z.string().min(1).nullish(),
  payload: z.record(z.string(), z.unknown()),
});

/** An event as emitted (before parsing). */
export type OutboxEvent = z.input<typeof outboxEventSchema>;
