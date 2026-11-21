/**
 * Triage's event handler (F-027), registered in
 * `src/events/handlers/index.ts`: on `message.stored` for mail from outside,
 * the message is triaged once. Idempotent: the triage row and its event
 * commit with the processed mark, a message that already has a row is left
 * alone, and suppressing an address twice changes nothing. A retryable
 * model failure retries the event; a permanent one labels the thread Needs
 * a look.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import type { WorkerBindings } from "../../config/env.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { triageMessage, type TriageDeps } from "./triage.ts";

export const TRIAGE_HANDLERS = Object.freeze({
  triaged: "triage.message_triaged",
});

const storedPayload = z.object({
  messageId: idSchema("msg"),
  mailboxId: idSchema("mbx"),
  threadId: idSchema("thr"),
  direction: z.enum(["inbound", "outbound"]),
  bounce: z.boolean(),
});

type TriageBindings = WorkerBindings & { MASTER_KEY?: string };

async function workerBindings(): Promise<TriageBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

/** What triage runs with in the Worker: the model layer, R2 and the event runtime. */
async function depsFor(context: HandlerContext): Promise<TriageDeps> {
  // Loaded on first use: these features import the event runtime, which
  // imports the handler registry, so static imports would be circular.
  const { createModelRunner, modelsContextFor } = await import("../models/index.ts");
  const { createEventRuntime } = await import("../../events/runtime.ts");
  const env = await workerBindings();
  const overrides = coordinatorOverrides();
  const now = overrides.now;
  const models = modelsContextFor(
    { ...env, MASTER_KEY: overrides.masterKey ?? env.MASTER_KEY },
    { logger: context.logger, ...(now === undefined ? {} : { now }) },
  );
  return {
    runner: createModelRunner(models),
    blobs: env.BLOBS,
    logger: context.logger,
    suppression: () =>
      Promise.resolve({
        runtime: createEventRuntime(env, {
          ...overrides.runtime,
          ...(now === undefined ? {} : { now }),
        }),
        logger: context.logger,
      }),
  };
}

export function triager(): EventHandler {
  return Object.freeze({
    name: TRIAGE_HANDLERS.triaged,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(storedPayload, event.payload, {
        source: "message.stored payload",
      });
      if (payload.direction !== "inbound") return;
      await triageMessage(await depsFor(context), context, event, {
        workspaceId: parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" }),
        messageId: payload.messageId,
        mailboxId: payload.mailboxId,
        threadId: payload.threadId,
        bounce: payload.bounce,
      });
    },
  } satisfies EventHandler);
}
