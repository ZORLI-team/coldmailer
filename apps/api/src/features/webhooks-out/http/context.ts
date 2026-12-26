/**
 * The webhook operations for one request: the context from the Worker's
 * bindings with the request's logger, and who is changing what (in which
 * workspace).
 */
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import type { WebhookContext } from "../context.ts";
import { webhookContextFor } from "../worker.ts";

export function webhooksOf(c: Context<AppEnv>): WebhookContext {
  return webhookContextFor(c.env, c.get("logger"));
}

export { changeOf } from "../../../http/routes/events/caller.ts";
