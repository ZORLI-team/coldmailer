import { describe, expect, it } from "vitest";
import { RESEARCH_SNIPPET_MAX_CHARACTERS } from "../constants/index.ts";
import {
  detectSiteSignals,
  isSiteSignalCode,
  quoteAround,
  SITE_SIGNAL_CODES,
  SITE_SIGNALS,
  siteSignalOf,
  type SignalPage,
} from "./index.ts";

const page = (html: string, overrides: Partial<SignalPage> = {}): SignalPage => ({
  url: "https://acme.example/",
  title: "Acme",
  html,
  hash: "a".repeat(64),
  fetchedAt: 1_700_000_000_000,
  rendered: false,
  ...overrides,
});

const present = (pages: readonly SignalPage[]) =>
  detectSiteSignals(pages)
    .observations.filter((each) => each.present)
    .map((each) => each.code);

const fold = (text: string) => text.replace(/\s+/g, " ").trim();

/** A labelled set: each page and the signals it shows, and nothing else. */
const LABELLED: readonly { name: string; html: string; codes: readonly string[] }[] = [
  {
    name: "dentist running Google Ads with no booking",
    html: `<html><head><script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789"></script></head><body><p>Call us to book.</p></body></html>`,
    codes: ["google_ads"],
  },
  {
    name: "salon with the Meta pixel and a Fresha link",
    html: `<script>!function(f,b,e,v,n,t,s){}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init', '1234');</script><a href="https://www.fresha.com/a/acme-salon">Book now</a>`,
    codes: ["meta_pixel", "online_booking"],
  },
  {
    name: "B2B site with LinkedIn Insight, Intercom and Greenhouse",
    html: `<script>_linkedin_partner_id = "42";</script><script src="https://widget.intercom.io/widget/abc"></script><a href="https://boards.greenhouse.io/acme">Careers</a>`,
    codes: ["linkedin_insight", "live_chat", "hiring_board"],
  },
  {
    name: "WordPress clinic with Calendly",
    html: `<link rel="stylesheet" href="/wp-content/themes/clinic/style.css"><a href="https://calendly.com/acme/consult">Schedule</a>`,
    codes: ["online_booking", "wordpress"],
  },
  {
    name: "Shopify store with TikTok and Tidio",
    html: `<script src="//cdn.shopify.com/s/files/1/theme.js"></script><script>ttq.load('C1');</script><script src="//code.tidio.co/abc.js"></script>`,
    codes: ["tiktok_pixel", "live_chat", "shopify"],
  },
  {
    name: "Wix site with GTM only",
    html: `<img src="https://static.wixstatic.com/media/a.png"><script>(function(w,d,s,l,i){})(window,document,'script','dataLayer','GTM-ABC123');</script>`,
    codes: ["wix", "tag_manager"],
  },
  {
    name: "Squarespace with Acuity",
    html: `<link href="https://static1.squarespace.com/static/x.css"><iframe src="https://app.acuityscheduling.com/schedule.php?owner=1"></iframe>`,
    codes: ["online_booking", "squarespace"],
  },
  {
    name: "Webflow startup with Lever, Drift and HubSpot",
    html: `<html data-wf-site="abc"><a href="https://jobs.lever.co/acme">Jobs</a><script src="https://js.driftt.com/include/x.js"></script><script src="//js.hs-scripts.com/1.js"></script></html>`,
    codes: ["live_chat", "hiring_board", "webflow", "hubspot"],
  },
  {
    name: "plain page with nothing",
    html: `<html><body><h1>Acme Plumbing</h1><p>Family run since 1982. We book by phone.</p></body></html>`,
    codes: [],
  },
  {
    name: "words that name a vendor are not a widget",
    html: `<p>We left Calendly and Intercom last year; our Google Ads agency moved on.</p>`,
    codes: [],
  },
];

describe("site signals", () => {
  it("CR-141 the catalog holds unique lower snake_case codes, each with patterns", () => {
    expect(new Set(SITE_SIGNAL_CODES).size).toBe(SITE_SIGNAL_CODES.length);
    for (const each of SITE_SIGNALS) {
      expect(each.code).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(each.patterns.length).toBeGreaterThan(0);
      expect(each.label).not.toBe("");
      expect(each.absentLabel).not.toBe("");
    }
    expect(isSiteSignalCode("google_ads")).toBe(true);
    expect(isSiteSignalCode("nope")).toBe(false);
    expect(siteSignalOf("online_booking")?.quotable).toBe(true);
    expect(siteSignalOf("wordpress")?.quotable).toBe(false);
  });

  it("CR-170 an ad tag says only that the tag is there, and no first email may use it", () => {
    const ads = SITE_SIGNALS.filter((each) => each.group === "ads");
    expect(ads).toHaveLength(4);
    for (const each of ads) {
      expect(each.quotable).toBe(false);
      expect(each.label).toMatch(/^Has a .*(tag|pixel)$/);
    }
  });

  it("CR-141 an unknown code is no signal", () => {
    expect(siteSignalOf("nope")).toBeNull();
  });

  for (const example of LABELLED)
    it(`CR-141 finds exactly the labelled signals: ${example.name}`, () => {
      expect(new Set(present([page(example.html)]))).toEqual(new Set(example.codes));
    });

  it("CR-141 observes every catalog signal, absent ones with no source", () => {
    const reading = detectSiteSignals([page(LABELLED[0]?.html ?? "")]);
    expect(reading.observations.map((each) => each.code)).toEqual([...SITE_SIGNAL_CODES]);
    expect(reading.pagesChecked).toBe(1);
    expect(reading.rendered).toBe(false);
    const booking = reading.observations.find((each) => each.code === "online_booking");
    expect(booking).toEqual({ code: "online_booking", present: false, source: null });
  });

  it("CR-141 a quote is the matched tag, word for word from the stored HTML", () => {
    const html = LABELLED[0]?.html ?? "";
    const ads = detectSiteSignals([page(html)]).observations.find(
      (each) => each.code === "google_ads",
    );
    expect(ads?.source?.quote).toBe(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789">`,
    );
    expect(fold(html)).toContain(ads?.source?.quote);
    expect(ads?.source).toMatchObject({ url: "https://acme.example/", title: "Acme" });
  });

  it("CR-141 a match inside a long script quotes the text around it, within the snippet limit", () => {
    const filler = "x".repeat(2000);
    const html = `<script>${filler} fbq('init', '99'); ${filler}</script>`;
    const quote = quoteAround(html, html.indexOf("fbq"), html.indexOf("fbq") + 11);
    expect(quote.length).toBeLessThanOrEqual(RESEARCH_SNIPPET_MAX_CHARACTERS);
    expect(quote).toContain("fbq('init'");
    expect(html).toContain(quote);
  });

  it("CR-141 the first page that shows a signal is its source, and a rendered page is noted", () => {
    const reading = detectSiteSignals([
      page("<p>Home</p>", { url: "https://acme.example/" }),
      page(`<a href="https://calendly.com/acme">Book</a>`, {
        url: "https://acme.example/contact",
        rendered: true,
      }),
      page(`<a href="https://calendly.com/acme/other">Book</a>`, {
        url: "https://acme.example/about",
      }),
    ]);
    const booking = reading.observations.find((each) => each.code === "online_booking");
    expect(booking?.source?.url).toBe("https://acme.example/contact");
    expect(reading.rendered).toBe(true);
    expect(reading.pagesChecked).toBe(3);
  });

  it("CR-141 no pages: every signal absent over none checked", () => {
    const reading = detectSiteSignals([]);
    expect(reading.pagesChecked).toBe(0);
    expect(reading.observations.every((each) => !each.present)).toBe(true);
  });
});
