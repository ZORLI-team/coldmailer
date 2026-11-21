// T-045: which pages the persona agent's `read_pages` tool may read
// (CL-SEC-06) and how it reads them through Browser Run, against the fake
// binding from @ce/testing. No browser runs and no host is reached.
import { PERSONA_AGENT_PAGES_PER_MESSAGE } from "@ce/core/constants";
import { fakeBrowserRun } from "@ce/testing/browser";
import { describe, expect, it } from "vitest";
import { browserRunReader, pagesToRead, readPages, sitesIn } from "./read-pages.ts";

const SITES = new Set(["invoicebot.example"]);

describe("the read_pages tool", () => {
  it("CL-SEC-06 takes the sites a person names, with or without https, and drops the rest of the text", () => {
    expect(
      sitesIn(
        "We sell InvoiceBot (https://www.InvoiceBot.example/pricing). Also see studio.example, thanks! Not 10.5 or e.g",
      ),
    ).toEqual(["invoicebot.example", "studio.example"]);
  });

  it("CL-SEC-06 reads public https pages of the named sites and their subdomains, at most a few per message", () => {
    const asked = [
      "https://invoicebot.example/#top",
      "https://invoicebot.example/",
      "https://blog.invoicebot.example/post",
      "https://notinvoicebot.example/",
      "http://invoicebot.example/plain",
      "https://user:secret@invoicebot.example/",
      "nonsense",
      ...Array.from(
        { length: PERSONA_AGENT_PAGES_PER_MESSAGE },
        (_, index) => `https://invoicebot.example/page-${String(index)}`,
      ),
    ];
    const picked = pagesToRead(asked, SITES).map((url) => url.href);
    expect(picked).toHaveLength(PERSONA_AGENT_PAGES_PER_MESSAGE);
    expect(picked.slice(0, 2)).toEqual([
      "https://invoicebot.example/",
      "https://blog.invoicebot.example/post",
    ]);
    expect(pagesToRead(asked, new Set())).toEqual([]);
  });

  it("AC-F034-3 reads a page's words through Browser Run's content action, with images and styles left out", async () => {
    const browser = fakeBrowserRun();
    browser.page("https://invoicebot.example/", {
      html: "<html><head><title>InvoiceBot</title><style>p{}</style></head><body><p>Reminders &amp; more.</p></body></html>",
      finalUrl: "https://www.invoicebot.example/",
    });
    const page = await browserRunReader(browser.binding)(new URL("https://invoicebot.example/"));
    expect(page).toEqual({
      url: "https://www.invoicebot.example/",
      title: "InvoiceBot",
      text: "Reminders & more.",
    });
    expect(browser.asked[0]?.options).toMatchObject({
      url: "https://invoicebot.example/",
      rejectResourceTypes: ["image", "media", "font", "stylesheet"],
    });
  });

  it("CL-SEC-06 a page Browser Run cannot read, that answers an error, or that moved to another site is not read", async () => {
    const browser = fakeBrowserRun();
    browser.fail("https://invoicebot.example/busy", 429);
    browser.page("https://invoicebot.example/gone", { html: "Not found", status: 404 });
    browser.page("https://invoicebot.example/moved", {
      html: "<p>Elsewhere</p>",
      finalUrl: "https://elsewhere.example/",
    });
    browser.page("https://invoicebot.example/ok", { html: "<p>Fine</p>", title: "Fine" });
    const outcomes = await readPages(
      browserRunReader(browser.binding),
      ["busy", "gone", "moved", "missing", "ok"].map(
        (path) => new URL(`https://invoicebot.example/${path}`),
      ),
    );
    expect(outcomes.map((outcome) => outcome.page?.title ?? null)).toEqual([
      null,
      null,
      null,
      null,
      "Fine",
    ]);
  });
});
