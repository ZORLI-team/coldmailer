/**
 * Reading the product page the offer agent drafts from (AC-F033-2): a GET
 * of the workspace's own site with no cookies or credentials, redirects
 * followed by hand (at most OFFER_PAGE_REDIRECTS_MAX, each address checked
 * like the first), OFFER_PAGE_TIMEOUT_SECONDS for the whole read, only
 * HTML or plain text, and at most OFFER_PAGE_MAX_BYTES of it. Anything else
 * is `offer.page_unreachable`; nothing of the page is stored.
 */
import {
  OFFER_PAGE_MAX_BYTES,
  OFFER_PAGE_REDIRECTS_MAX,
  OFFER_PAGE_TIMEOUT_SECONDS,
} from "@ce/core/constants";
import { AppError, isAppError } from "@ce/core/errors";
import { OFFER_ERRORS } from "../errors.ts";
import type { PageFetch } from "../network.ts";
import { readableAddress } from "./address.ts";
import { pageText, type PageText } from "./text.ts";

const MS_PER_SECOND = 1000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const READABLE = /^(text\/html|application\/xhtml\+xml|text\/plain)\b/i;

export interface ProductPage extends PageText {
  /** Where the page was read, after redirects. */
  readonly url: string;
}

function unreachable(details: Record<string, string | number>, cause?: unknown): AppError {
  return new AppError(OFFER_ERRORS.pageUnreachable, { details, cause });
}

async function readCapped(response: Response): Promise<string> {
  const body: ReadableStream<Uint8Array> | null = response.body;
  if (body === null) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < OFFER_PAGE_MAX_BYTES) {
    const chunk: ReadableStreamReadResult<Uint8Array> = await reader.read();
    if (chunk.done) break;
    const { value } = chunk;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(Math.min(size, OFFER_PAGE_MAX_BYTES));
  let at = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, bytes.length - at);
    bytes.set(part, at);
    at += part.length;
  }
  return new TextDecoder().decode(bytes);
}

async function follow(fetchPage: PageFetch, start: URL, signal: AbortSignal) {
  let url = start;
  for (let hops = 0; ; hops += 1) {
    const response = await fetchPage(url.href, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { Accept: "text/html, text/plain;q=0.8" },
    });
    if (!REDIRECTS.has(response.status)) return { url, response };
    await response.body?.cancel();
    const location = response.headers.get("Location");
    if (location === null || hops >= OFFER_PAGE_REDIRECTS_MAX)
      throw unreachable({ reason: "redirects", status: response.status });
    url = readableAddress(new URL(location, url).href);
  }
}

/** The page at `address`, as text for the model. */
export async function readProductPage(fetchPage: PageFetch, address: string): Promise<ProductPage> {
  const start = readableAddress(address);
  const signal = AbortSignal.timeout(OFFER_PAGE_TIMEOUT_SECONDS * MS_PER_SECOND);
  try {
    const { url, response } = await follow(fetchPage, start, signal);
    if (!response.ok) {
      await response.body?.cancel();
      throw unreachable({ reason: "status", status: response.status });
    }
    const type = response.headers.get("Content-Type") ?? "";
    if (!READABLE.test(type)) {
      await response.body?.cancel();
      throw unreachable({ reason: "content_type" });
    }
    return { url: url.href, ...pageText(await readCapped(response)) };
  } catch (error) {
    if (isAppError(error)) throw error;
    throw unreachable({ reason: "network" }, error);
  }
}
