/**
 * Reading a company's site for research (AC-F037-1, AC-F037-4), politely:
 * at most the persona's page budget (never above RESEARCH_MAX_PAGES) of
 * addresses, home page first, one at a time; a page stored in the R2 cache
 * within PAGE_CACHE_DAYS is used as it is; otherwise robots.txt is read
 * once (only when the site must be asked) and honoured for every address
 * and redirect; each page is read with the Worker's `fetch`, and through
 * Browser Run when that gives no page or too little text
 * (RESEARCH_PAGE_TEXT_MIN_CHARACTERS) and the Worker has the binding. Each
 * page read is stored in the cache. When no page could be read, the answer
 * says why: robots.txt, a site that refuses us, or nothing reachable.
 */
import {
  RESEARCH_MAX_PAGES,
  RESEARCH_PAGE_MAX_BYTES,
  RESEARCH_PAGE_TEXT_MIN_CHARACTERS,
} from "@ce/core/constants";
import type { ResearchPage } from "@ce/db";
import type { PageFetch } from "../../../features/offers/index.ts";
import { pageText } from "../../../features/offers/page/text.ts";
import { browserPage, type BrowserQuickActions } from "./browser.ts";
import type { PageCache, StoredPage } from "./cache.ts";
import { detailsOf, linksOf, pagesToRead } from "./pick.ts";
import { fetchPage, getRobotsTxt, readCapped, type PageRead } from "./read.ts";
import { robotsFromStatus, UNREACHABLE, type Robots } from "./robots.ts";
import { homeOf, robotsPath } from "./site.ts";

export interface SiteReader {
  readonly fetchPage: PageFetch;
  readonly browser: BrowserQuickActions | null;
  readonly cache: PageCache;
}

export type SiteThinReason = "blocked_by_robots" | "blocked" | "unreachable";

export interface SiteRead {
  /** Every address tried, in order, with what came of it. */
  readonly pages: ResearchPage[];
  /** Why nothing could be read, or null when at least one page was. */
  readonly thinReason: SiteThinReason | null;
}

async function robotsOf(reader: SiteReader, domain: string): Promise<Robots> {
  try {
    const response = await getRobotsTxt(reader.fetchPage, new URL("/robots.txt", homeOf(domain)));
    const text = response.ok ? await readCapped(response, RESEARCH_PAGE_MAX_BYTES) : "";
    if (!response.ok) await response.body?.cancel();
    return robotsFromStatus(response.status, text);
  } catch {
    // RFC 9309: a robots.txt that cannot be reached disallows everything; the site is unreachable.
    return UNREACHABLE;
  }
}

const enough = (html: string) => pageText(html).text.length >= RESEARCH_PAGE_TEXT_MIN_CHARACTERS;

function recordOf(address: string, outcome: ResearchPage["outcome"]): ResearchPage {
  return { address, url: address, title: null, via: "none", outcome, hash: null, fetchedAt: null };
}

function readRecord(address: string, page: StoredPage, via: ResearchPage["via"]): ResearchPage {
  return {
    address,
    url: page.url,
    title: pageText(page.html).title,
    via,
    outcome: "read",
    hash: page.hash,
    fetchedAt: page.fetchedAt,
  };
}

/** Reads one address: from the cache, with fetch, then through Browser Run. */
async function readOne(
  reader: SiteReader,
  domain: string,
  address: string,
  robots: () => Promise<Robots>,
): Promise<{ record: ResearchPage; html: string | null }> {
  const cached = await reader.cache.fresh(address);
  if (cached !== null) return { record: readRecord(address, cached, "cache"), html: cached.html };
  const url = new URL(address);
  const rules = await robots();
  if (!rules.allows(robotsPath(url)))
    return {
      record: recordOf(address, rules === UNREACHABLE ? "failed" : "disallowed"),
      html: null,
    };
  let read: PageRead = await fetchPage(reader.fetchPage, url, domain, rules);
  let via: "fetch" | "browser" = "fetch";
  const thin = read.kind === "page" ? !enough(read.html) : read.kind !== "disallowed";
  if (thin && reader.browser !== null) {
    const rendered = await browserPage(reader.browser, url, domain, rules);
    if (rendered.kind === "page" || (read.kind === "failed" && rendered.kind !== "failed")) {
      read = rendered;
      via = "browser";
    }
  }
  if (read.kind === "page") {
    const stored = await reader.cache.put(address, read.html, via, read.url);
    return { record: readRecord(address, stored, via), html: stored.html };
  }
  const outcome =
    read.kind === "disallowed" ? "disallowed" : read.kind === "blocked" ? "blocked" : "failed";
  return { record: recordOf(address, outcome), html: null };
}

function thinReasonOf(pages: readonly ResearchPage[]): SiteThinReason | null {
  if (pages.some((page) => page.outcome === "read")) return null;
  if (pages.length > 0 && pages.every((page) => page.outcome === "disallowed"))
    return "blocked_by_robots";
  if (pages.some((page) => page.outcome === "blocked")) return "blocked";
  return "unreachable";
}

/** Reads the site of the company at `domain` for the persona's kinds of page, within `maxPages`. */
export async function readSite(
  reader: SiteReader,
  domain: string,
  kinds: readonly string[],
  maxPages: number,
): Promise<SiteRead> {
  const budget = Math.max(1, Math.min(maxPages, RESEARCH_MAX_PAGES));
  let rules: Promise<Robots> | null = null;
  const robots = () => (rules ??= robotsOf(reader, domain));
  const home = homeOf(domain).href;
  const first = await readOne(reader, domain, home, robots);
  const pages: ResearchPage[] = [first.record];
  const links = first.html === null ? [] : linksOf(first.html, first.record.url, domain);
  const details: string[] = [];
  const read = async (address: string) => {
    if (pages.length >= budget) return;
    if (pages.some((page) => page.address === address || page.url === address)) return;
    const { record, html } = await readOne(reader, domain, address, robots);
    pages.push(record);
    if (html !== null) details.push(...detailsOf(record.url, linksOf(html, record.url, domain)));
  };
  for (const address of pagesToRead(kinds, links, home, budget - 1)) await read(address);
  // A list of case studies, jobs or news says little; the ones it names say how work is done (CR-188).
  for (const address of details.slice()) await read(address);
  return { pages, thinReason: thinReasonOf(pages) };
}
