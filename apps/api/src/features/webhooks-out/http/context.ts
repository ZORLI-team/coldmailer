/**
 * The webhook operations for one request: the context from the Worker's
 * bindings with the request's logger, and who is changing what (in which
 * workspace).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import type { Change, WebhookContext } from "../context.ts";
import { webhookContextFor } from "../worker.ts";

export function webhooksOf(c: Context<AppEnv>): WebhookContext {
  return webhookContextFor(c.env, c.get("logger"));
}

/** The member (or API key) acting, in the workspace the request names. */
export async function changeOf(c: Context<AppEnv>): Promise<Change> {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, workspaceId, correlationId: c.get("correlationId") };
}
