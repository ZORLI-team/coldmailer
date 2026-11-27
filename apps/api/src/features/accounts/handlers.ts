/**
 * Account memory's event handler (CR-124), registered in
 * `src/events/handlers/index.ts`: on `thread.matched`, the message adds what
 * it tells to its company's account (`link.ts`). Idempotent: every write
 * commits with the processed mark, and inserts skip what already exists.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import type { BlobReader } from "../triage/read.ts";
import { linkMessage } from "./link.ts";

export const ACCOUNT_HANDLERS = Object.freeze({ linked: "accounts.message_linked" });

const matchedPayload = z.object({ threadId: idSchema("thr"), messageId: idSchema("msg") });

async function blobs(): Promise<BlobReader> {
  const { env } = await import("cloudflare:workers");
  return env.BLOBS;
}

export function accountLinker(): EventHandler {
  return Object.freeze({
    name: ACCOUNT_HANDLERS.linked,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const ids = parseWith(matchedPayload, event.payload, { source: "thread.matched payload" });
      await linkMessage(context, await blobs(), ids);
    },
  } satisfies EventHandler);
}
