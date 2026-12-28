/**
 * Which pages research reads for a company (AC-F037-1): the home page, then
 * one page for each kind the persona names in its research settings
 * ("Careers page", "Services or pricing page"), found among the home page's
 * links on the company's own site by the words of the kind (and a few
 * common names for it: jobs for careers, plans for pricing). A page nobody
 * links to is guessed at `/<word>` only when the home page has no links at
 * all, as one drawn by a script (CR-189). An about page and a team page are
 * both read when both are linked and there is room (CR-172). A persona that
 * names no pages gets DEFAULT_PAGES. What room is left goes to the linked
 * pages where people write plainly (TELLING_PAGES), then to the contact page,
 * where the company shows its addresses (CR-249), then to single case
 * studies, jobs and news items the telling pages list (CR-189).
 */
import { RESEARCH_DETAIL_PAGES_MAX } from "@ce/core/constants";
import { isReadableAddress } from "../../../features/offers/page/address.ts";
import { onSite, pageAddress } from "./site.ts";

export const DEFAULT_PAGES = Object.freeze([
  "About page",
  "Services or pricing page",
  "Customers page",
  "Careers page",
  "News page",
]);

/** Read for every persona when linked and there is room: they say what happened and how work is done. */
export const TELLING_PAGES = Object.freeze(["Customers page", "Careers page", "News page"]);

/** Shows how the company writes its addresses, and often who to write to (CR-249). */
const CONTACT_PAGE = "Contact page";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "or",
  "the",
  "our",
  "their",
  "its",
  "of",
  "for",
  "on",
  "with",
  "page",
  "pages",
  "site",
  "website",
  "section",
]);

/** Other names sites give a kind of page. */
const SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  careers: ["career", "jobs", "job", "hiring", "join", "vacancies", "openings", "work-with-us"],
  about: ["about-us", "team", "company", "story", "who-we-are"],
  pricing: ["prices", "plans", "price"],
  services: ["service", "what-we-do", "solutions", "capabilities", "expertise"],
  customers: [
    "clients",
    "case-studies",
    "case-study",
    "success-stories",
    "portfolio",
    "projects",
    "work",
  ],
  news: ["press", "blog", "insights", "articles"],
  blog: ["news", "insights", "articles", "press"],
  contact: ["contact-us"],
};

/** An about page and a team page are read both, when both are linked: people are on either (CR-172). */
const ABOUT = ["about", "about-us", "company", "story", "who-we-are"];
const TEAM = ["team", "people", "leadership", "founders", "staff"];

/** "Join our team" leads to jobs, not to people. */
const JOBS = ["careers", ...(SYNONYMS["careers"] ?? [])];

const ASSET = /\.(pdf|jpe?g|png|gif|svg|webp|zip|mp4|mp3|css|js|xml|json|ico)$/i;

export interface SiteLink {
  readonly url: string;
  /** The link's words, lower case. */
  readonly text: string;
}

const WORD = /[a-z0-9]+(?:-[a-z0-9]+)*/g;

function decodeEntities(text: string): string {
  return text.replace(/&amp;/g, "&").replace(/&#0*39;|&apos;/g, "'");
}

interface Anchor {
  readonly url: URL;
  readonly text: string;
}

function anchorsOf(html: string, base: string): Anchor[] {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].flatMap((match) => {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[1] ?? "");
    const target = href?.[1] ?? href?.[2] ?? href?.[3];
    if (target === undefined || target.startsWith("#")) return [];
    const address = decodeEntities(target);
    if (!URL.canParse(address, base)) return [];
    const text = (match[2] ?? "").replace(/<[^>]*>/g, " ").toLowerCase();
    return [{ url: new URL(address, base), text }];
  });
}

/** The links of a page that lead to other pages of the company's site, in page order. */
export function linksOf(html: string, base: string, domain: string): SiteLink[] {
  const links = new Map<string, SiteLink>();
  const home = pageAddress(new URL(base));
  for (const { url, text } of anchorsOf(html, base)) {
    if (!onSite(url, domain) || ASSET.test(url.pathname)) continue;
    const address = pageAddress(url);
    if (address === home || links.has(address)) continue;
    links.set(address, { url: address, text });
  }
  return [...links.values()];
}

/** The words that name a kind of page, with their other names. */
export function wordsOf(kind: string): string[] {
  const words = (kind.toLowerCase().match(WORD) ?? []).filter((word) => !STOP_WORDS.has(word));
  return [...new Set(words.flatMap((word) => [word, ...(SYNONYMS[word] ?? [])]))];
}

function matches(link: SiteLink, words: readonly string[]): boolean {
  const path = new URL(link.url).pathname.toLowerCase();
  const segments = path.split("/").filter((segment) => segment !== "");
  const text = new Set(link.text.match(WORD) ?? []);
  return words.some(
    (word) =>
      segments.some((segment) => segment === word || segment.split("-").includes(word)) ||
      text.has(word),
  );
}

/** The first link to a page of this kind not chosen yet; "join our team" is about jobs, not people or work. */
function linkedPage(
  links: readonly SiteLink[],
  words: readonly string[],
  chosen: readonly string[],
): string | null {
  const jobs = words.includes("careers") || words.includes("jobs");
  const link = links.find(
    (each) => !chosen.includes(each.url) && matches(each, words) && (jobs || !matches(each, JOBS)),
  );
  return link?.url ?? null;
}

/**
 * At most `budget` addresses to read after the home page, one per kind, in
 * the persona's order; then, for a persona that names the about page, the
 * about or team page not read yet, if the home page links to it.
 */
export function pagesToRead(
  kinds: readonly string[],
  links: readonly SiteLink[],
  home: string,
  budget: number,
): string[] {
  const chosen: string[] = [];
  const wanted = kinds.length === 0 ? DEFAULT_PAGES : kinds;
  for (const kind of wanted) {
    if (chosen.length >= budget) break;
    const words = wordsOf(kind);
    const [first] = words;
    if (first === undefined) continue;
    const link = linkedPage(links, words, chosen);
    if (link !== null) chosen.push(link);
    // A site that links to no such page has none; only one we cannot see the links of is guessed at.
    else if (links.length === 0) {
      const address = pageAddress(new URL(`/${first}`, home));
      if (!chosen.includes(address)) chosen.push(address);
    }
  }
  if (wanted.some((kind) => wordsOf(kind).includes("about")))
    for (const words of [ABOUT, TEAM]) {
      if (chosen.length >= budget) break;
      const linked = links.filter((link) => matches(link, words) && !matches(link, JOBS));
      const [first] = linked;
      if (first !== undefined && !linked.some((link) => chosen.includes(link.url)))
        chosen.push(first.url);
    }
  for (const kind of [...TELLING_PAGES, CONTACT_PAGE]) {
    if (chosen.length >= budget) break;
    const words = wordsOf(kind);
    if (links.some((each) => chosen.includes(each.url) && matches(each, words))) continue;
    const link = linkedPage(links, words, chosen);
    if (link !== null) chosen.push(link);
  }
  return chosen;
}

/** The single case studies, jobs or news items a page lists, at most RESEARCH_DETAIL_PAGES_MAX; none for another kind of page. */
export function detailsOf(page: string, links: readonly SiteLink[]): string[] {
  const own: SiteLink = { url: page, text: "" };
  if (!TELLING_PAGES.some((kind) => matches(own, wordsOf(kind)))) return [];
  const { pathname } = new URL(page);
  const under = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return links
    .filter(({ url }) => {
      const path = new URL(url).pathname;
      return path.startsWith(under) && path.length > under.length;
    })
    .map(({ url }) => url)
    .slice(0, RESEARCH_DETAIL_PAGES_MAX);
}

/** Networks whose pages need a sign-in to read. */
const SIGN_IN_HOSTS =
  /(?:^|\.)(?:linkedin|facebook|instagram|twitter|x|tiktok|pinterest|youtube|threads)\.(?:com|net)$/;

/** The public pages elsewhere that a page links to, such as a job board: an agent may open them itself. */
export function outsideLinksOf(html: string, base: string, domain: string): string[] {
  const found = new Set<string>();
  for (const { url } of anchorsOf(html, base))
    if (!onSite(url, domain) && isReadableAddress(url) && !ASSET.test(url.pathname))
      if (!SIGN_IN_HOSTS.test(url.hostname) && url.pathname !== "/") found.add(pageAddress(url));
  return [...found];
}
