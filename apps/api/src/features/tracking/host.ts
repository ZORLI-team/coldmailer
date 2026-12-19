/**
 * `/c/{token}` and `/o/{token}` on tracking hosts (F-046), registered with
 * `trackingHostRoutes.define` (F-045's host router):
 *
 * - a click token signed for the host's workspace, whose message and link
 *   position were stored when the email was sent, records the click and
 *   redirects (302) to that stored destination. Anything else is 404 and
 *   redirects nowhere: no destination is ever read from the request, so the
 *   host is never an open redirect (AC-F046-1);
 * - an open token of one of the workspace's messages records the open and
 *   answers a transparent GIF; anything else is 404.
 *
 * GET and HEAD are recorded (F-047 tells a HEAD from a person); other
 * methods are 405. A prefetch (`Sec-Purpose`, `Purpose` or `X-Moz` saying
 * so) is never recorded (CR-139): a click's prefetch is refused with 503,
 * which browsers take as "fetch it again when followed", so the person's
 * own click is the one recorded; an open's prefetch gets the image. A hit
 * that cannot be recorded is logged and still answered, so a reader always
 * reaches the page.
 */
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { and, eq, messages, trackedLinks } from "@ce/db";
import type { WorkerEnv } from "../../config/env.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { setupSecretsOf } from "../../platform/setup/index.ts";
import type { TrackingHost } from "../tracking-domains/index.ts";
import { CLICK_PATH, OPEN_PATH } from "./paths.ts";
import { recordHit, requesterOf, type Hit } from "./record.ts";
import { readClickToken, readOpenToken } from "./token.ts";

const HTTP_FOUND = 302;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_UNAVAILABLE = 503;
const PREFETCH_HEADERS = ["sec-purpose", "purpose", "x-purpose", "x-moz"];
const READS = new Set(["GET", "HEAD"]);
const HEADERS = {
  "x-robots-tag": "noindex, nofollow",
  "cache-control": "no-store, private",
  "referrer-policy": "no-referrer",
};
/** A 1×1 transparent GIF. */
const PIXEL = Uint8Array.from(
  atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
  (char) => char.charCodeAt(0),
);

let clock: () => number = Date.now;

/** Replaces the tracking hosts' clock; answers the previous one. Tests only. */
export function setTrackingHostClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

function text(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", ...HEADERS, ...headers },
  });
}

const notFound = () => text("This link is not valid.\n", HTTP_NOT_FOUND);

/** Whether the request is a browser's or mail app's prefetch rather than someone following the link. */
export function isPrefetch(request: Request): boolean {
  return PREFETCH_HEADERS.some((name) =>
    /\b(?:prefetch|prerender|preview)\b/i.test(request.headers.get(name) ?? ""),
  );
}

function tokenOf(request: Request, prefix: string): string | null {
  const token = new URL(request.url).pathname.slice(prefix.length);
  return token === "" ? null : token;
}

function contextOf(env: WorkerEnv) {
  const runtime = createEventRuntime(env, { now: () => clock() });
  const logger = createLogger({ correlationId: newId("cor"), fields: { feature: "tracking" } });
  return { runtime, logger, masterKey: setupSecretsOf(env).MASTER_KEY };
}

async function record(
  context: ReturnType<typeof contextOf>,
  workspaceId: Id<"ws">,
  hit: Hit,
  request: Request,
): Promise<void> {
  try {
    await recordHit(context.runtime, context.logger, workspaceId, hit, requesterOf(request));
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.warn("tracking hit not recorded", { kind: hit.kind, code, errorKind: kind });
  }
}

/** `/c/{token}`: records the click, then redirects to the stored destination. */
export async function serveClick(
  request: Request,
  host: TrackingHost,
  env: WorkerEnv,
): Promise<Response> {
  if (!READS.has(request.method))
    return text("Method not allowed\n", HTTP_METHOD_NOT_ALLOWED, { allow: "GET, HEAD" });
  const token = tokenOf(request, CLICK_PATH);
  if (token === null) return notFound();
  const context = contextOf(env);
  const link = await readClickToken(context.masterKey, host.workspaceId, token).catch(() => null);
  if (link === null) return notFound();
  const [stored] = await context.runtime.db.forWorkspace(host.workspaceId).select(trackedLinks, {
    where: and(
      eq(trackedLinks.messageId, link.messageId),
      eq(trackedLinks.position, link.position),
    ),
    limit: 1,
  });
  if (stored === undefined) return notFound();
  if (isPrefetch(request))
    return text("Not prefetched.\n", HTTP_UNAVAILABLE, { "retry-after": "0" });
  await record(context, host.workspaceId, { kind: "click", ...link }, request);
  return new Response(null, { status: HTTP_FOUND, headers: { location: stored.url, ...HEADERS } });
}

/** `/o/{token}`: records the open and answers the transparent image. */
export async function serveOpen(
  request: Request,
  host: TrackingHost,
  env: WorkerEnv,
): Promise<Response> {
  if (!READS.has(request.method))
    return text("Method not allowed\n", HTTP_METHOD_NOT_ALLOWED, { allow: "GET, HEAD" });
  const token = tokenOf(request, OPEN_PATH);
  if (token === null) return notFound();
  const context = contextOf(env);
  const messageId = await readOpenToken(context.masterKey, host.workspaceId, token).catch(
    () => null,
  );
  if (messageId === null) return notFound();
  const [message] = await context.runtime.db.forWorkspace(host.workspaceId).select(messages, {
    where: eq(messages.id, messageId),
    limit: 1,
  });
  if (message === undefined) return notFound();
  if (!isPrefetch(request))
    await record(context, host.workspaceId, { kind: "open", messageId }, request);
  return new Response(request.method === "HEAD" ? null : PIXEL, {
    status: 200,
    headers: { "content-type": "image/gif", ...HEADERS },
  });
}
