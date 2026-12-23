/**
 * Which pages research reads for a company (AC-F037-1): the home page, then
 * one page for each kind the persona names in its research settings
 * ("Careers page", "Services or pricing page"), found among the home page's
 * links on the company's own site by the words of the kind (and a few
 * common names for it: jobs for careers, plans for pricing), or else
 * guessed at `/<word>`. An about page and a team page are both read when
 * both are linked and there is room (CR-172). A persona that names no pages gets DEFAULT_PAGES.
 */
import { onSite, pageAddress } from "./site.ts";

export const DEFAULT_PAGES = Object.freeze([
  "About page",
  "Services or pricing page",
  "Careers page",
]);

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
  customers: ["clients", "case-studies", "portfolio", "work"],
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

/** The links of a page that lead to other pages of the company's site, in page order. */
export function linksOf(html: string, base: string, domain: string): SiteLink[] {
  const links = new Map<string, SiteLink>();
  const home = pageAddress(new URL(base));
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[1] ?? "");
    const target = href?.[1] ?? href?.[2] ?? href?.[3];
    if (target === undefined || target.startsWith("#")) continue;
    let url: URL;
    try {
      url = new URL(decodeEntities(target), base);
    } catch {
      continue;
    }
    if (!onSite(url, domain) || ASSET.test(url.pathname)) continue;
    const address = pageAddress(url);
    if (address === home || links.has(address)) continue;
    const text = (match[2] ?? "").replace(/<[^>]*>/g, " ").toLowerCase();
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
    const people = words.includes("about") ? links.filter((each) => !matches(each, JOBS)) : links;
    const link = people.find((each) => !chosen.includes(each.url) && matches(each, words));
    const address = link?.url ?? pageAddress(new URL(`/${first}`, home));
    if (!chosen.includes(address)) chosen.push(address);
  }
  if (wanted.some((kind) => wordsOf(kind).includes("about")))
    for (const words of [ABOUT, TEAM]) {
      if (chosen.length >= budget) break;
      const linked = links.filter((link) => matches(link, words) && !matches(link, JOBS));
      const [first] = linked;
      if (first !== undefined && !linked.some((link) => chosen.includes(link.url)))
        chosen.push(first.url);
    }
  return chosen;
}
