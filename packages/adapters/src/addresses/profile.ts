/**
 * A page on a site many share, such as a YouTube channel or an Instagram
 * account (CR-258). There the host names nobody, so the page itself is
 * whose record it is: `youtube.com/@copperleaf`, written one way however it
 * was given. Any other address, and a page of such a site that is nobody's
 * own (a video, a search), is known by its domain alone.
 */
import { normalizeDomain } from "./domain.ts";

/** Which of a site's pages are someone's own: the parts of the path that name them, or null. */
type OwnPage = (parts: readonly string[]) => readonly string[] | null;

const lower = (parts: readonly string[]) => parts.map((part) => part.toLowerCase());

/** `/name`, unless the site uses that word itself. */
const first =
  (...taken: string[]): OwnPage =>
  ([name = ""]) =>
    name === "" || name.includes(".php") || taken.includes(name.toLowerCase())
      ? null
      : lower([name]);

/** `/@name`. */
const handle: OwnPage = ([name = ""]) => (/^@./.test(name) ? lower([name]) : null);

/** `/kind/name`, for these kinds; the name as written where capitals tell two apart. */
const under =
  (kinds: readonly string[], { exact = false } = {}): OwnPage =>
  ([kind = "", name = ""]) =>
    !kinds.includes(kind.toLowerCase()) || name === ""
      ? null
      : [kind.toLowerCase(), exact ? name : name.toLowerCase()];

const either =
  (...ways: readonly OwnPage[]): OwnPage =>
  (parts) =>
    ways.reduce<readonly string[] | null>((found, way) => found ?? way(parts), null);

const OWN_PAGES: Readonly<Record<string, OwnPage>> = {
  "youtube.com": either(handle, under(["channel"], { exact: true }), under(["c", "user"])),
  "tiktok.com": handle,
  "threads.net": handle,
  "threads.com": handle,
  "medium.com": either(handle, first("m", "tag", "search", "about", "me", "p", "membership")),
  "instagram.com": first("p", "reel", "reels", "stories", "explore", "tv", "accounts", "about"),
  "x.com": first("i", "home", "search", "explore", "hashtag", "intent", "share", "settings"),
  "facebook.com": either(
    under(["groups"]),
    first(..."groups pages people events watch share sharer marketplace login help".split(" ")),
  ),
  "linkedin.com": under(["in", "company", "school", "showcase"]),
  "twitch.tv": first("directory", "videos", "p", "downloads", "search", "settings"),
  "pinterest.com": first("pin", "search", "ideas", "today", "categories"),
  "github.com": first(..."features topics search about orgs marketplace login pricing".split(" ")),
  "patreon.com": either(under(["c"]), first("posts", "search", "explore", "login", "about")),
  "etsy.com": under(["shop"]),
  "linktr.ee": first(),
  "open.spotify.com": under(["show", "artist"], { exact: true }),
};

/** Other names of the same site. */
const SAME_SITE: Readonly<Record<string, string>> = {
  "m.youtube.com": "youtube.com",
  "twitter.com": "x.com",
  "mobile.twitter.com": "x.com",
  "m.facebook.com": "facebook.com",
  "fb.com": "facebook.com",
  "m.twitch.tv": "twitch.tv",
};

/** Longer than any name these sites allow. */
const NAME_LENGTH = 100;
const NAME = /^@?[\p{L}\p{N}._~-]+$/u;

function partsOf(input: string): string[] | null {
  const text = input.trim();
  const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(url)) return null;
  try {
    return new URL(url).pathname
      .split("/")
      .filter((part) => part !== "")
      .map(decodeURIComponent);
  } catch {
    return null;
  }
}

/** What a record is known by: someone's own page on a shared site, else the domain; null when `input` names neither. */
export function normalizeSite(input: string): string | null {
  const domain = normalizeDomain(input);
  if (domain === null) return null;
  const site = SAME_SITE[domain] ?? domain;
  const own = OWN_PAGES[site]?.(partsOf(input) ?? []) ?? null;
  if (own === null || !own.every((part) => part.length <= NAME_LENGTH && NAME.test(part)))
    return domain;
  return `${site}/${own.join("/")}`;
}

/** Whether a record is known by a page on a shared site, so that its host is not its own. */
export const isSharedSite = (site: string): boolean => site.includes("/");

/** The host of what a record is known by. */
export const hostOfSite = (site: string): string => site.split("/", 1)[0] ?? site;
