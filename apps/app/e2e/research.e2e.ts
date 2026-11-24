/**
 * "Research the rest" in Chromium (CR-121): against the real API Worker,
 * the App Worker and the fake BuildBase, with the demo seeded (its seven
 * agencies researched for the demo persona), the signed-in founder imports
 * two more agencies; the persona screen, under calibration, says the API's
 * count of two waiting and asks to research them; the progress, the
 * companies, the way to Review and stopping follow. The request and its
 * progress are the page's stand-ins, so no research Workflow reads a site
 * and nothing outside localhost is reached. Every state passes axe with no
 * sideways scroll at 375 and 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import {
  importTwoAgencies,
  openResearch,
  researchSection,
  RUNNING,
  standInResearch,
} from "./research-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
let browser: Browser;
let founder: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(stack, page);
  seedDemoDatabase(stack);
  await importTwoAgencies(stack, page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("research the rest", () => {
  it("CR-121 the persona screen counts the companies waiting, researches them, shows progress and stops", async () => {
    const page = await founder.newPage();
    await openResearch(stack, page, /^2 companies wait for research with version \d+\.$/);
    const section = researchSection(page);
    await section.getByText("Each company uses one research run from your plan.").waitFor();

    // The stand-in answers; the later route sees each request first and passes it on.
    await standInResearch(stack, page, RUNNING);
    const asked: { method: string; body: string | null }[] = [];
    await page.route(`${stack.apiOrigin}/v1/personas/*/research**`, async (route) => {
      asked.push({ method: route.request().method(), body: route.request().postData() });
      await route.fallback();
    });
    await section.getByRole("button", { name: "Research 2 companies" }).click();
    await page.getByText("Research started for 1 company").waitFor();
    await section.getByText("Researching: 1 of 4 done, 2 running, 1 waiting.").waitFor();
    expect(asked.find((each) => each.method === "POST")?.body).toBe("{}");
    await section.getByText("1 on your do-not-contact list").waitFor();
    expect(await section.getByRole("link", { name: "Open Review" }).getAttribute("href")).toBe(
      "/review",
    );
    await section.getByText("Which companies?").click();
    await section.getByRole("table").getByText("Orbital PR").waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await section.getByRole("button", { name: "Stop research" }).click();
    await expect.poll(() => asked.filter((each) => each.method === "POST").length).toBe(2);
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 CR-121 the research section passes axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await openResearch(stack, page, "2 companies wait for research");
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await standInResearch(stack, page, RUNNING);
        await page.reload();
        await researchSection(page).getByText("Researching:").waitFor();
        await researchSection(page).getByText("Which companies?").click();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
