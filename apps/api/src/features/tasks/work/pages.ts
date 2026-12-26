/**
 * Looking at what an agent cites (CR-185): whether a quote is on its page,
 * and whether a link opens. A page is read as research reads one (stored
 * pages first, robots.txt honoured, one site, a size and a time limit), and
 * only public https addresses are asked for (CL-SEC-06). A page we may
 * not or cannot read is no fault of the agent: the answer is kept, marked
 * as not checked.
 */
import { RESEARCH_PAGE_MAX_BYTES, RESEARCH_PAGE_REDIRECTS_MAX } from "@ce/core/constants";
import { quoteIsOn } from "@ce/core/tasks";
import type { PageCache } from "../../../workflows/research/fetch/cache.ts";
import {
  fetchPage,
  getOnce,
  getRobotsTxt,
  readCapped,
} from "../../../workflows/research/fetch/read.ts";
import {
  robotsFromStatus,
  UNREACHABLE,
  type Robots,
} from "../../../workflows/research/fetch/robots.ts";
import { homeOf } from "../../../workflows/research/fetch/site.ts";
import type { PageFetch } from "../../offers/index.ts";
import { isReadableAddress } from "../../offers/page/address.ts";
import { visibleText } from "../../offers/page/text.ts";

const NOT_THERE = new Set([401, 404, 410]);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** `yes`, `no`, or `unknown` when we could not look. */
export type Looked = "yes" | "no" | "unknown";

export interface PageLooker {
  quoteOnPage(address: string, quote: string): Promise<Looked>;
  linkOpens(address: string): Promise<Looked>;
}

async function robotsOf(fetcher: PageFetch, host: string): Promise<Robots> {
  try {
    const response = await getRobotsTxt(fetcher, new URL("/robots.txt", homeOf(host)));
    const text = response.ok ? await readCapped(response, RESEARCH_PAGE_MAX_BYTES) : "";
    if (!response.ok) await response.body?.cancel();
    return robotsFromStatus(response.status, text);
  } catch {
    return UNREACHABLE;
  }
}

async function opens(fetcher: PageFetch, start: URL): Promise<Looked> {
  let url = start;
  for (let hops = 0; hops <= RESEARCH_PAGE_REDIRECTS_MAX; hops += 1) {
    if (!isReadableAddress(url)) return "no";
    const response = await getOnce(fetcher, url, "*/*");
    await response.body?.cancel();
    if (response.ok) return "yes";
    if (NOT_THERE.has(response.status)) return "no";
    const location = response.headers.get("Location");
    if (!REDIRECTS.has(response.status) || location === null) return "unknown";
    url = new URL(location, url);
  }
  return "no";
}

/** Looks with `fetcher`, each address once however many answers cite it. */
export function pageLooker(fetcher: PageFetch, cache: PageCache): PageLooker {
  const read = new Map<string, Promise<string | null>>();

  async function wordsOf(url: URL): Promise<string | null> {
    if (!isReadableAddress(url)) return null;
    const robots = await robotsOf(fetcher, url.hostname);
    const page = await fetchPage(fetcher, url, url.hostname, robots);
    return page.kind === "page" ? visibleText(page.html) : null;
  }

  function live(url: URL): Promise<string | null> {
    const known = read.get(url.href) ?? wordsOf(url);
    read.set(url.href, known);
    return known;
  }

  return Object.freeze({
    async quoteOnPage(address: string, quote: string): Promise<Looked> {
      const url = new URL(address);
      url.hash = "";
      const stored = await cache.stored(url.href);
      if (stored !== null && quoteIsOn(visibleText(stored.html), quote)) return "yes";
      const words = await live(url);
      if (words === null) return "unknown";
      return quoteIsOn(words, quote) ? "yes" : "no";
    },
    async linkOpens(address: string): Promise<Looked> {
      if (!URL.canParse(address)) return "no";
      try {
        return await opens(fetcher, new URL(address));
      } catch {
        // No answer, such as a time-out, is no fault of whoever gave the link (CR-221).
        return "unknown";
      }
    },
  });
}
