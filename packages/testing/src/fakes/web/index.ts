/**
 * `@ce/testing/fakes/web`: a fake public web for research tests (F-037).
 * Pass `web.fetch` as the code's fetch: it answers the sites a test set up,
 * page by path, with their robots.txt (none by default, which allows
 * everything), and records every request with its user agent. A host no
 * site was set up for fails as a DNS failure would; a site can refuse
 * every request (403, 429...) or be offline. Nothing reaches a real host.
 */

export interface FakeWebPage {
  readonly html?: string;
  /** 200 by default. */
  readonly status?: number;
  /** `text/html; charset=utf-8` by default. */
  readonly contentType?: string;
  /** Where a redirect (a 3xx status) points. */
  readonly location?: string;
}

export interface FakeWebRequest {
  readonly url: string;
  readonly method: string;
  readonly userAgent: string | null;
}

export interface FakeWebSite {
  /** Pages by path (`/`, `/careers`); a string is an HTML page answered 200. */
  readonly pages: Readonly<Record<string, string | FakeWebPage>>;
  /** The text of `/robots.txt`, or none (404). */
  readonly robots?: string;
  /** The bare domain's robots.txt redirects (301) to `www.`'s, as many sites do. */
  readonly robotsOnWww?: boolean;
}

export interface FakeWeb {
  readonly requested: FakeWebRequest[];
  /** Sets up (or replaces) the site of `domain`, answered on `domain` and `www.<domain>`. */
  site(domain: string, site: FakeWebSite): void;
  /** Every request to `domain` (robots.txt included) answers `status`. */
  block(domain: string, status?: number): void;
  /** Every request to `domain` fails as a network error would. */
  offline(domain: string): void;
  /** The paths asked of `domain`, in order. */
  pathsAsked(domain: string): string[];
  readonly fetch: (input: string, init?: RequestInit) => Promise<Response>;
  reset(): void;
}

const MOVED = 301;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const HTML = "text/html; charset=utf-8";

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

function answer(page: string | FakeWebPage): Response {
  const entry: FakeWebPage = typeof page === "string" ? { html: page } : page;
  const headers = new Headers({ "Content-Type": entry.contentType ?? HTML });
  if (entry.location !== undefined) headers.set("Location", entry.location);
  return new Response(entry.html ?? "", { status: entry.status ?? 200, headers });
}

export function createFakeWeb(): FakeWeb {
  const sites = new Map<string, FakeWebSite>();
  const blocked = new Map<string, number>();
  const down = new Set<string>();
  const web: FakeWeb = {
    requested: [],
    site(domain, site) {
      sites.set(bare(domain), site);
    },
    block(domain, status = FORBIDDEN) {
      blocked.set(bare(domain), status);
    },
    offline(domain) {
      down.add(bare(domain));
    },
    pathsAsked(domain) {
      return web.requested
        .map((request) => new URL(request.url))
        .filter((url) => bare(url.hostname) === bare(domain))
        .map((url) => `${url.pathname}${url.search}`);
    },
    fetch(input, init) {
      const request = new Request(input, init);
      web.requested.push({
        url: request.url,
        method: request.method,
        userAgent: request.headers.get("User-Agent"),
      });
      const url = new URL(request.url);
      const host = bare(url.hostname);
      const site = sites.get(host);
      if (down.has(host) || (site === undefined && !blocked.has(host)))
        return Promise.reject(new TypeError(`The fake web has no ${url.hostname}.`));
      const status = blocked.get(host);
      if (status !== undefined)
        return Promise.resolve(
          new Response("Access denied", { status, headers: { "Content-Type": HTML } }),
        );
      if (url.pathname === "/robots.txt" && site?.robotsOnWww === true && host === url.hostname)
        return Promise.resolve(
          new Response(null, {
            status: MOVED,
            headers: { Location: `https://www.${host}/robots.txt` },
          }),
        );
      if (url.pathname === "/robots.txt")
        return Promise.resolve(
          site?.robots === undefined
            ? new Response("Not found", { status: NOT_FOUND })
            : new Response(site.robots, { headers: { "Content-Type": "text/plain" } }),
        );
      const page = site?.pages[`${url.pathname}${url.search}`] ?? site?.pages[url.pathname];
      return Promise.resolve(
        page === undefined ? new Response("Not found", { status: NOT_FOUND }) : answer(page),
      );
    },
    reset() {
      sites.clear();
      blocked.clear();
      down.clear();
      web.requested.length = 0;
    },
  };
  return web;
}
