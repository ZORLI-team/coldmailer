/**
 * `/u/{token}` on tracking hosts (F-045, T-060): the unsubscribe link of a
 * cold email sent while its workspace had an active tracking domain
 * (`unsubscribeHeaders` picks that host). It behaves as the platform's
 * `/u/{token}` (AC-F023-2): GET and HEAD only show the confirm page, so a
 * link scanner or prefetcher changes nothing; a POST with a valid token
 * (RFC 8058 one-click, or the page's button) suppresses the address at once.
 *
 * A tracking host belongs to one workspace, so it accepts only that
 * workspace's tokens: another workspace's token, or one that is not ours,
 * answers the "link does not work" page (404) and suppresses nothing.
 * Other methods are 405. The pages are the platform's own, rendered by the
 * caller's `page` (`src/http/routes/unsubscribe/page.ts`), and are answered
 * on the tracking host, so the confirm button posts back to it.
 */
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import type { WorkerEnv } from "../../../config/env.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import type { TrackingHost, TrackingHostHandler } from "../../tracking-domains/index.ts";
import { UNSUBSCRIBE_PATH } from "../headers.ts";
import { readUnsubscribeToken } from "../token.ts";
import { unsubscribe, unsubscribeNow, type UnsubscribeContext } from "../unsubscribe.ts";

/** The prefix tracking hosts serve unsubscribe links under. */
export const UNSUBSCRIBE_HOST_PATH = `${UNSUBSCRIBE_PATH}/`;

export type UnsubscribeHostPage = "confirm" | "unsubscribed" | "invalid";

export interface UnsubscribeHostPages {
  /** The full HTML of one page; its text is fixed. */
  page: (page: UnsubscribeHostPage) => string;
  /** The headers of every page (no caching, indexing, framing or referrer). */
  headers: Readonly<Record<string, string>>;
  /** The confirm button's hidden field and value, which mark a confirmation. */
  confirmField: string;
  confirmValue: string;
}

const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const READS = new Set(["GET", "HEAD"]);
const ALLOWED = "GET, HEAD, POST";
const FORM_TYPES = ["application/x-www-form-urlencoded", "multipart/form-data"];

function contextOf(env: WorkerEnv): UnsubscribeContext {
  const correlationId = newId("cor");
  return {
    runtime: createEventRuntime(env, { now: unsubscribeNow }),
    logger: createLogger({ correlationId, fields: { feature: "suppression", host: "tracking" } }),
    masterKey: setupSecretsOf(env).MASTER_KEY,
    correlationId,
  };
}

/** The token when it is ours and signed for the host's workspace; null for anything else. */
async function tokenFor(
  context: UnsubscribeContext,
  request: Request,
  host: TrackingHost,
): Promise<string | null> {
  const token = new URL(request.url).pathname.slice(UNSUBSCRIBE_HOST_PATH.length);
  if (token === "") return null;
  try {
    const read = await readUnsubscribeToken(context.masterKey, token);
    return read?.workspaceId === host.workspaceId ? token : null;
  } catch {
    // Without MASTER_KEY no token can be ours: the page says the link does not work.
    context.logger.warn("unsubscribe token refused", { reason: "no_master_key" });
    return null;
  }
}

async function sourceOf(
  request: Request,
  pages: UnsubscribeHostPages,
): Promise<"one_click" | "confirm_page"> {
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!FORM_TYPES.some((form) => type.startsWith(form))) return "one_click";
  const form = await request.formData().catch(() => null);
  return form?.get(pages.confirmField) === pages.confirmValue ? "confirm_page" : "one_click";
}

/** The handler `trackingHostRoutes.define(UNSUBSCRIBE_HOST_PATH, …)` registers. */
export function unsubscribeHostHandler(pages: UnsubscribeHostPages): TrackingHostHandler {
  const answer = (page: UnsubscribeHostPage, status: number, head: boolean) =>
    new Response(head ? null : pages.page(page), {
      status,
      headers: { "content-type": "text/html; charset=UTF-8", ...pages.headers },
    });

  return async (request, host, env) => {
    const method = request.method.toUpperCase();
    if (!READS.has(method) && method !== "POST")
      return new Response("Method not allowed\n", {
        status: HTTP_METHOD_NOT_ALLOWED,
        headers: { "content-type": "text/plain; charset=utf-8", allow: ALLOWED, ...pages.headers },
      });
    const context = contextOf(env);
    const token = await tokenFor(context, request, host);
    const head = method === "HEAD";
    if (token === null) return answer("invalid", HTTP_NOT_FOUND, head);
    if (READS.has(method)) return answer("confirm", 200, head);
    const outcome = await unsubscribe(context, token, await sourceOf(request, pages));
    return outcome === "invalid_token"
      ? answer("invalid", HTTP_NOT_FOUND, false)
      : answer("unsubscribed", 200, false);
  };
}
