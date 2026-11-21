// T-045: the fake Browser Run binding answers the `content` quick action the
// way Browser Run does, so the persona agent's tests never start a browser.
import { describe, expect, it } from "vitest";
import { fakeBrowserRun } from "../src/browser/index.ts";

describe("the fake Browser Run binding", () => {
  it("answers a scripted page with its HTML, status, title and final address", async () => {
    const browser = fakeBrowserRun();
    browser.page("https://invoicebot.example/", {
      html: "<title>InvoiceBot</title>",
      title: "InvoiceBot",
      finalUrl: "https://www.invoicebot.example/",
    });
    const response = await browser.binding.quickAction("content", {
      url: "https://invoicebot.example/",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      result: "<title>InvoiceBot</title>",
      meta: { status: 200, title: "InvoiceBot", finalUrl: "https://www.invoicebot.example/" },
    });
    expect(browser.asked).toEqual([
      { action: "content", options: { url: "https://invoicebot.example/" } },
    ]);
  });

  it("fails unknown pages and scripted failures with Browser Run's error envelope", async () => {
    const browser = fakeBrowserRun();
    browser.fail("https://busy.example/", 429);
    const busy = await browser.binding.quickAction("content", { url: "https://busy.example/" });
    expect(busy.status).toBe(429);
    expect(await busy.json()).toMatchObject({ success: false });
    const unknown = await browser.binding.quickAction("content", { url: "https://gone.example/" });
    expect(unknown.status).toBe(422);
    expect((await browser.binding.quickAction("content", {})).status).toBe(400);
    browser.reset();
    expect(browser.asked).toEqual([]);
  });
});
