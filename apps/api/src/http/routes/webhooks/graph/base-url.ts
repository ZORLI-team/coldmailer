/**
 * The API's own address, which Graph's subscriptions call back
 * (`<API>/v1/webhooks/graph/notifications` and `/lifecycle`). The keeper
 * runs from a Cron Trigger, without a request to read it from, so it takes
 * API_BASE_URL when set (D-024), else the origin the Microsoft OAuth
 * callback last arrived on, which the API remembers in KV: every Microsoft
 * mailbox connects through that callback, so the address is known before
 * any subscription is needed.
 */
import type { MiddlewareHandler } from "hono";
import type { WorkerVariables } from "../../../../config/env.ts";
import type { AppEnv } from "../../../types.ts";

const API_BASE_KEY = "graph_webhooks:api_base";

function httpsOrigin(text: string | undefined): string | null {
  if (text === undefined || !URL.canParse(text.trim())) return null;
  const url = new URL(text.trim());
  return url.protocol === "https:" ? url.origin : null;
}

export async function apiBaseOf(vars: WorkerVariables, kv: KVNamespace): Promise<string | null> {
  return httpsOrigin(vars.API_BASE_URL) ?? httpsOrigin((await kv.get(API_BASE_KEY)) ?? undefined);
}

/** Remembers the origin a request arrived on, when it is https and new. */
export async function rememberApiBase(kv: KVNamespace, requestUrl: string): Promise<void> {
  const origin = httpsOrigin(requestUrl);
  if (origin !== null && (await kv.get(API_BASE_KEY)) !== origin)
    await kv.put(API_BASE_KEY, origin);
}

/** Middleware for the OAuth callback path: remembers the API's address, then goes on. */
export const rememberApiBaseMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  await rememberApiBase(c.env.CACHE, c.req.url);
  await next();
};
