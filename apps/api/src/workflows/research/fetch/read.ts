/**
 * Reading one company page with the Worker's own `fetch` (AC-F037-1): a
 * GET with our user agent and no cookies or credentials, redirects followed
 * by hand (at most RESEARCH_PAGE_REDIRECTS_MAX, each kept on the company's
 * site and allowed by its robots.txt), RESEARCH_PAGE_TIMEOUT_SECONDS for the
 * whole read, only HTML or plain text, and at most RESEARCH_PAGE_MAX_BYTES
 * of it. A refusal (401, 403, 429, 451) is told apart from other failures,
 * so a site that blocks us is marked thin (AC-F037-4).
 */
import {
  RESEARCH_PAGE_MAX_BYTES,
  RESEARCH_PAGE_REDIRECTS_MAX,
  RESEARCH_PAGE_TIMEOUT_SECONDS,
} from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import type { PageFetch } from "../../../features/offers/index.ts";
import { isReadableAddress } from "../../../features/offers/page/address.ts";
import { RESEARCH_USER_AGENT, robotsFromStatus, UNREACHABLE, type Robots } from "./robots.ts";
import { homeOf, onSite, pageAddress, robotsPath } from "./site.ts";

const NOT_FOUND = 404;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const REFUSALS = new Set([401, 403, 429, 451]);
const READABLE = /^(text\/html|application\/xhtml\+xml|text\/plain)\b/i;

/** What reading one address gave. */
export type PageRead =
  | { readonly kind: "page"; readonly url: string; readonly html: string }
  | { readonly kind: "blocked"; readonly status: number }
  | { readonly kind: "disallowed" }
  | { readonly kind: "failed"; readonly reason: string };

/** Reads at most `limit` bytes of a body as text. */
export async function readCapped(response: Response, limit: number): Promise<string> {
  const body: ReadableStream<Uint8Array> | null = response.body;
  if (body === null) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < limit) {
    const chunk: ReadableStreamReadResult<Uint8Array> = await reader.read();
    if (chunk.done) break;
    chunks.push(chunk.value);
    size += chunk.value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(Math.min(size, limit));
  let at = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, bytes.length - at);
    bytes.set(part, at);
    at += part.length;
  }
  return new TextDecoder().decode(bytes);
}

/** A GET of `url` with research's headers, the timeout and no redirects followed. */
export async function getOnce(fetchPage: PageFetch, url: URL, accept: string): Promise<Response> {
  return await fetchPage(url.href, {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(RESEARCH_PAGE_TIMEOUT_SECONDS * MS_PER_SECOND),
    headers: { Accept: accept, "User-Agent": RESEARCH_USER_AGENT },
  });
}

/**
 * GETs a site's robots.txt, following up to RESEARCH_PAGE_REDIRECTS_MAX
 * redirects (RFC 9309, section 2.3.1.2: an apex that sends robots.txt to
 * `www` is common). Answers the last response; past the limit, a 404, which
 * RFC 9309 lets a crawler read as "unavailable" (everything allowed), and so
 * does a redirect to an address research may not open (CR-221).
 */
export async function getRobotsTxt(fetchPage: PageFetch, start: URL): Promise<Response> {
  let url = start;
  for (let hops = 0; ; hops += 1) {
    const response = await getOnce(fetchPage, url, "text/plain");
    if (!REDIRECTS.has(response.status)) return response;
    await response.body?.cancel();
    const location = response.headers.get("Location");
    const next = location === null ? null : new URL(location, url);
    if (next === null || !isReadableAddress(next) || hops >= RESEARCH_PAGE_REDIRECTS_MAX)
      return new Response(null, { status: NOT_FOUND });
    url = next;
  }
}

async function follow(
  fetchPage: PageFetch,
  start: URL,
  domain: string,
  robots: Robots,
): Promise<{ url: URL; response: Response } | PageRead> {
  let url = start;
  for (let hops = 0; ; hops += 1) {
    const response = await getOnce(fetchPage, url, "text/html, text/plain;q=0.8");
    if (!REDIRECTS.has(response.status)) return { url, response };
    await response.body?.cancel();
    const location = response.headers.get("Location");
    if (location === null || hops >= RESEARCH_PAGE_REDIRECTS_MAX)
      return { kind: "failed", reason: "redirects" };
    const next = new URL(location, url);
    if (!onSite(next, domain)) return { kind: "failed", reason: "left_site" };
    if (!robots.allows(robotsPath(next))) return { kind: "disallowed" };
    url = next;
  }
}

/** Reads `url` of the company at `domain`; never throws. */
export async function fetchPage(
  fetchPage: PageFetch,
  url: URL,
  domain: string,
  robots: Robots,
): Promise<PageRead> {
  try {
    const followed = await follow(fetchPage, url, domain, robots);
    if ("kind" in followed) return followed;
    const { response } = followed;
    if (REFUSALS.has(response.status)) {
      await response.body?.cancel();
      return { kind: "blocked", status: response.status };
    }
    if (!response.ok) {
      await response.body?.cancel();
      return { kind: "failed", reason: `status_${String(response.status)}` };
    }
    if (!READABLE.test(response.headers.get("Content-Type") ?? "")) {
      await response.body?.cancel();
      return { kind: "failed", reason: "content_type" };
    }
    return {
      kind: "page",
      url: pageAddress(followed.url),
      html: await readCapped(response, RESEARCH_PAGE_MAX_BYTES),
    };
  } catch {
    return { kind: "failed", reason: "network" };
  }
}

/** A site's robots rules; one that cannot be reached disallows everything (RFC 9309). */
export async function siteRobots(fetchPage: PageFetch, domain: string): Promise<Robots> {
  try {
    const response = await getRobotsTxt(fetchPage, new URL("/robots.txt", homeOf(domain)));
    const text = response.ok ? await readCapped(response, RESEARCH_PAGE_MAX_BYTES) : "";
    if (!response.ok) await response.body?.cancel();
    return robotsFromStatus(response.status, text);
  } catch {
    return UNREACHABLE;
  }
}
