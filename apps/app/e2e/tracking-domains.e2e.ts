/**
 * F-045's browser checks: in Chromium against the real API Worker, the fake
 * BuildBase and a fake Cloudflare for SaaS API (e2e/fake-cloudflare.ts, set
 * as the instance's Cloudflare API address), the first admin (an instance
 * admin) connects Cloudflare for SaaS, adds a tracking domain, sees the
 * CNAME to add and Pending, then Active after Check now. The API Worker then
 * serves the hostname: robots.txt disallows crawling, the root redirects to
 * the company website, an unknown host is refused. The page passes axe at
 * 375 and 1280 px in both themes without scrolling sideways. Fake values
 * only; no real Cloudflare API is called.
 */
import { request as httpRequest } from "node:http";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import {
  FAKE_SAAS_TOKEN,
  FAKE_ZONE,
  startFakeCloudflare,
  useFakeCloudflare,
  type FakeCloudflare,
} from "./fake-cloudflare.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const HOSTNAME = "track.brightside.example";

let stack: Stack;
let cloudflare: FakeCloudflare;
let browser: Browser;
let admin: BrowserContext;

async function openScreen(page?: Page): Promise<Page> {
  const opened = page ?? (await admin.newPage());
  await opened.goto(`${stack.appOrigin}/settings/tracking-domains`);
  await opened.getByRole("heading", { level: 1, name: "Tracking domains" }).waitFor();
  return opened;
}

/** A GET to the stack's API Worker as if it reached `host` (Cloudflare for SaaS sends the customer's host). */
function getAs(
  host: string,
  path: string,
): Promise<{ status: number; location: string; body: string }> {
  const api = new URL(stack.apiOrigin);
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      { hostname: api.hostname, port: api.port, path, headers: { host } },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (body += chunk));
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            location: response.headers.location ?? "",
            body,
          });
        });
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}

beforeAll(async () => {
  stack = await startStack();
  cloudflare = await startFakeCloudflare();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(stack, page);
  await page.close();
  useFakeCloudflare(stack, cloudflare);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
  await cloudflare.close();
});

describe("tracking domains in the browser", () => {
  it("AC-F045-1 the instance admin connects Cloudflare for SaaS, adds a domain, sees the CNAME and Pending, then Active", async () => {
    const page = await openScreen();
    await page.getByText("Tracking domains are not set up yet").waitFor();
    const setup = page.getByRole("form", { name: "Cloudflare for SaaS (this instance)" });
    await setup.getByLabel("Zone id", { exact: true }).fill(FAKE_ZONE.id);
    await setup.getByLabel("API token", { exact: true }).fill(FAKE_SAAS_TOKEN);
    await setup.getByRole("button", { name: "Test and save" }).click();
    await page.getByText(`Connected to the zone ${FAKE_ZONE.name}`, { exact: false }).waitFor();
    expect(await page.content()).not.toContain(FAKE_SAAS_TOKEN);

    const form = page.getByRole("form", { name: "Add a tracking domain" });
    await form.getByLabel("Hostname", { exact: true }).fill(HOSTNAME);
    await form.getByLabel("Website", { exact: true }).fill("https://brightside.example/hello");
    await form.getByRole("button", { name: "Add tracking domain" }).click();
    const row = page.getByRole("row").filter({ hasText: HOSTNAME });
    await row.getByText("Pending").waitFor();
    const records = page.getByRole("region", { name: "Records to add" });
    expect(await records.getByRole("textbox").first().inputValue()).toBe(HOSTNAME);
    expect(await records.getByRole("textbox").nth(1).inputValue()).toBe(FAKE_ZONE.fallbackOrigin);
    expect(cloudflare.hostnames.map((each) => each.hostname)).toEqual([HOSTNAME]);

    cloudflare.activate(HOSTNAME);
    await page.getByRole("button", { name: `Actions for ${HOSTNAME}` }).click();
    await page.getByRole("menuitem", { name: "Check now" }).click();
    await row.getByText("Active").waitFor();
    expect(await page.getByRole("region", { name: "Records to add" }).count()).toBe(0);
    await page.close();
  });

  it("AC-F045-2 the API Worker serves the tracking domain: robots.txt, the root redirect, and refuses unknown hosts", async () => {
    const robots = await getAs(HOSTNAME, "/robots.txt");
    expect(robots).toMatchObject({ status: 200, body: "User-agent: *\nDisallow: /\n" });
    const root = await getAs(HOSTNAME, "/");
    expect(root).toMatchObject({ status: 302, location: "https://brightside.example/hello" });
    const unknown = await getAs("track.stranger.example", "/");
    expect(unknown.status).toBe(421);
    const api = await getAs(`api.${FAKE_ZONE.name}`, "/health");
    expect(api.status).toBe(200);
  });

  it("CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280]) {
        const page = await admin.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await openScreen(page);
        await page.getByRole("row").filter({ hasText: HOSTNAME }).waitFor();
        expect(await axeViolations(page), `${theme} ${String(width)}`).toEqual([]);
        expect(await scrollsSideways(page), `${theme} ${String(width)}`).toBe(false);
        await page.close();
      }
  });
});
