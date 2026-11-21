/**
 * The data rights routes' context for one request: the signed-in member,
 * the event runtime, R2, the persona agents and a logger. Every route needs
 * `data.export` ("Export data", Owners and Admins); exporting, downloading
 * and deleting also need a recent sign-in (AC-F052-3).
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { workerConversations } from "../conversations.ts";

export const DATA_EXPORT = "data.export";

export async function dataRightsOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  return {
    member,
    runtime: createEventRuntime(c.env),
    blobs: c.env.BLOBS,
    conversations: workerConversations,
    logger: c.get("logger"),
    correlationId: c.get("correlationId"),
  };
}
