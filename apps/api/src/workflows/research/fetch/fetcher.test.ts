// T-048: reading a company's site politely (AC-F037-1, AC-F037-4): the page
// budget, robots.txt, the R2 page cache and Browser Run as the fallback,
// against the fake web and the fake Browser Run binding, with local R2.
import { PAGE_CACHE_DAYS, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import { fakeBrowserRun } from "@ce/testing/browser";
import { createFakeWeb } from "@ce/testing/fakes/web";
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { pageKey, r2PageCache } from "./cache.ts";
import { readSite, type SiteReader } from "./fetcher.ts";
import { getRobotsTxt } from "./read.ts";
import { RESEARCH_AGENT_TOKEN } from "./robots.ts";

const TEXT =
  "<p>" + "Agencies on monthly retainers trust us with their billing. ".repeat(8) + "</p>";

function setup(options: { browser?: boolean } = {}) {
  const web = createFakeWeb();
  const browser = fakeBrowserRun();
  const clock = new FakeClock(Date.UTC(2100, 0, 4, 9));
  const domain = `${crypto.randomUUID().slice(0, 8)}.example`;
  const reader: SiteReader = {
    fetchPage: web.fetch,
    browser: options.browser === true ? browser.binding : null,
    cache: r2PageCache(env.BLOBS, () => clock.now()),
  };
  return { web, browser, clock, domain, reader };
}

const many = (count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, at) => [
      `/page-${String(at)}`,
      `${TEXT}<a href="/">Home</a>`,
    ]),
  );
const homeLinking = (count: number) =>
  TEXT +
  Array.from(
    { length: count },
    (_, at) => `<a href="/page-${String(at)}">Page ${String(at)}</a>`,
  ).join("");

describe("reading a company's site", () => {
  it("CR-189 goes on from the list of case studies to single ones, within the budget", async () => {
    const pages = {
      "/": `${TEXT}<a href="/services">Services</a><a href="/case-studies">Case studies</a>`,
      "/services": TEXT,
      "/case-studies": `${TEXT}<a href="/case-studies/bakery">One</a><a href="/case-studies/garage">Two</a>`,
      "/case-studies/bakery": TEXT,
      "/case-studies/garage": TEXT,
    };
    const paths = async (budget: number) => {
      const { web, domain, reader } = setup();
      web.site(domain, { pages });
      const { pages: read } = await readSite(reader, domain, ["Services page"], budget);
      return read.map(({ url }) => new URL(url).pathname);
    };
    const all = ["/", "/services", "/case-studies", "/case-studies/bakery", "/case-studies/garage"];
    expect(await paths(8)).toEqual(all);
    expect(await paths(4)).toEqual(all.slice(0, 4));
  });

  it("AC-F037-1 reads at most the persona's page budget, and never more than RESEARCH_MAX_PAGES", async () => {
    const { web, domain, reader } = setup();
    const kinds = Array.from({ length: RESEARCH_MAX_PAGES + 4 }, (_, at) => `page ${String(at)}`);
    web.site(domain, {
      pages: { "/": homeLinking(RESEARCH_MAX_PAGES + 4), ...many(RESEARCH_MAX_PAGES + 4) },
    });
    const all = await readSite(reader, domain, kinds, RESEARCH_MAX_PAGES + 4);
    expect(all.pages).toHaveLength(RESEARCH_MAX_PAGES);
    expect(web.pathsAsked(domain).filter((path) => path !== "/robots.txt")).toHaveLength(
      RESEARCH_MAX_PAGES,
    );
    const other = setup();
    other.web.site(other.domain, { pages: { "/": homeLinking(4), ...many(4) } });
    const three = await readSite(other.reader, other.domain, kinds, 3);
    expect(three.pages.map((page) => new URL(page.url).pathname)).toEqual([
      "/",
      "/page-0",
      "/page-1",
    ]);
  });

  it("AC-F037-1 honours robots.txt for every page and redirect, and names itself in the user agent", async () => {
    const { web, domain, reader } = setup();
    web.site(domain, {
      robots: `User-agent: ${RESEARCH_AGENT_TOKEN}\nDisallow: /careers\nDisallow: /secret`,
      pages: {
        "/": `${TEXT}<a href="/careers">Careers</a><a href="/services">Services</a>`,
        "/services": { status: 302, location: "/secret" },
        "/careers": TEXT,
      },
    });
    const read = await readSite(reader, domain, ["Careers page", "Services page"], 8);
    expect(read.pages.map((page) => [new URL(page.address).pathname, page.outcome])).toEqual([
      ["/", "read"],
      ["/careers", "disallowed"],
      ["/services", "disallowed"],
    ]);
    expect(web.pathsAsked(domain)).toEqual(["/robots.txt", "/", "/services"]);
    expect(new Set(web.requested.map((request) => request.userAgent))).toEqual(
      new Set([expect.stringContaining(RESEARCH_AGENT_TOKEN) as unknown]),
    );
  });

  it("CR-139 follows a robots.txt redirect from the bare domain to www and honours it", async () => {
    const { web, domain, reader } = setup();
    web.site(domain, {
      robotsOnWww: true,
      robots: `User-agent: *\nDisallow: /careers`,
      pages: { "/": `${TEXT}<a href="/careers">Careers</a>`, "/careers": TEXT },
    });
    const read = await readSite(reader, domain, ["Careers page"], 8);
    expect(read.thinReason).toBeNull();
    expect(read.pages.map((page) => [new URL(page.address).pathname, page.outcome])).toEqual([
      ["/", "read"],
      ["/careers", "disallowed"],
    ]);
    expect(web.pathsAsked(domain).slice(0, 2)).toEqual(["/robots.txt", "/robots.txt"]);
  });

  it("CR-221 a robots.txt that points inside a private network is not followed", async () => {
    const robots = new URL("https://northwind.example/robots.txt");
    let asked = 0;
    const response = await getRobotsTxt(() => {
      asked += 1;
      return Promise.resolve(Response.redirect("https://127.0.0.1/robots.txt"));
    }, robots);
    expect([response.status, asked]).toEqual([404, 1]);
  });

  it("AC-F037-1 stores each page in R2 under pages/<domain>/<hash>.html and reads it from there for PAGE_CACHE_DAYS", async () => {
    const { web, domain, reader, clock } = setup();
    web.site(domain, { pages: { "/": TEXT } });
    const first = await readSite(reader, domain, [], 1);
    expect(first.pages[0]).toMatchObject({ via: "fetch", outcome: "read" });
    const key = await pageKey(`https://${domain}/`);
    expect(key.startsWith(`pages/${domain}/`)).toBe(true);
    expect(key.slice(`pages/${domain}/`.length)).toMatch(/^[0-9a-f]{64}\.html$/);
    const object = await env.BLOBS.get(key);
    expect(await object?.text()).toBe(TEXT);
    expect(object?.customMetadata).toMatchObject({
      url: `https://${domain}/`,
      hash: first.pages[0]?.hash,
    });

    web.requested.length = 0;
    clock.advance((PAGE_CACHE_DAYS - 1) * MS_PER_DAY);
    const cached = await readSite(reader, domain, [], 1);
    expect(cached.pages[0]).toMatchObject({ via: "cache", hash: first.pages[0]?.hash });
    expect(web.requested).toEqual([]);

    clock.advance(2 * MS_PER_DAY);
    const again = await readSite(reader, domain, [], 1);
    expect(again.pages[0]).toMatchObject({ via: "fetch" });
    expect(web.pathsAsked(domain)).toEqual(["/robots.txt", "/"]);
  });

  it("AC-F037-1 reads a page drawn by scripts, or one fetch cannot get, through Browser Run", async () => {
    const { web, browser, domain, reader } = setup({ browser: true });
    web.site(domain, {
      pages: {
        "/": `<div id="app"></div><a href="/careers">Careers</a>`,
        "/careers": { status: 500 },
      },
    });
    browser.page(`https://${domain}/`, { html: `${TEXT}<a href="/careers">Careers</a>` });
    browser.page(`https://${domain}/careers`, { html: TEXT });
    const read = await readSite(reader, domain, ["Careers page"], 8);
    expect(read.pages.map((page) => [new URL(page.url).pathname, page.via, page.outcome])).toEqual([
      ["/", "browser", "read"],
      ["/careers", "browser", "read"],
    ]);
    expect(browser.asked.map((call) => call.options["url"])).toEqual([
      `https://${domain}/`,
      `https://${domain}/careers`,
    ]);
  });

  it("AC-F037-4 says why nothing was read: a site that refuses us, or one that cannot be reached", async () => {
    const blocked = setup({ browser: true });
    blocked.web.block(blocked.domain, 403);
    blocked.browser.page(`https://${blocked.domain}/`, { html: "Denied", status: 403 });
    expect((await readSite(blocked.reader, blocked.domain, [], 8)).thinReason).toBe("blocked");
    const down = setup();
    down.web.site(down.domain, { pages: {} });
    down.web.offline(down.domain);
    const read = await readSite(down.reader, down.domain, ["About page"], 8);
    // robots.txt cannot be reached, so nothing is read (RFC 9309), and the site counts as unreachable.
    expect(read.thinReason).toBe("unreachable");
    expect(down.web.pathsAsked(down.domain)).toEqual(["/robots.txt"]);
    const missing = setup();
    missing.web.site(missing.domain, { pages: {} });
    expect((await readSite(missing.reader, missing.domain, ["About page"], 8)).thinReason).toBe(
      "unreachable",
    );
  });
});
