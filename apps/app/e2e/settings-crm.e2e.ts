/**
 * T-084's browser checks of Settings: CRM (F-048, AC-F048-4; CR-091): in
 * Chromium against the real API Worker and the fake BuildBase. HubSpot
 * starts off and an import then says why it cannot run (the real API's
 * answer; HubSpot is not asked); the first admin turns it on with a fake
 * private app token, which comes back only masked; an import is answered in
 * the browser as the API would after asking a fake HubSpot, so HubSpot is
 * never called. The screen passes axe at 375 and 1280 px in both themes
 * without scrolling sideways.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import {
  answerImport,
  FAKE_HUBSPOT_TOKEN,
  openCrm,
  runImport,
  turnOnHubSpot,
} from "./settings-crm-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(stack, page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

const masked = `On, with this workspace's key ••••${FAKE_HUBSPOT_TOKEN.slice(-4)}.`;

describe("Settings: CRM in the browser", () => {
  it("AC-F048-4 HubSpot is off at first, and an import says it is not running", async () => {
    const page = await admin.newPage();
    await openCrm(stack, page);
    const row = page.getByRole("listitem", { name: "HubSpot" });
    await row.getByText("Off. No key yet.").waitFor();
    await runImport(page);
    await page.getByText("HubSpot is not running yet.", { exact: false }).waitFor();
    await page.close();
  });

  it("AC-F048-4 the admin turns HubSpot on with the workspace's own token, shown only masked, and it is kept", async () => {
    const page = await admin.newPage();
    await openCrm(stack, page);
    await turnOnHubSpot(page);
    await page.getByRole("listitem", { name: "HubSpot" }).getByText("Running").waitFor();
    await page.reload();
    const row = page.getByRole("listitem", { name: "HubSpot" });
    await row.getByText(masked).waitFor();
    expect(
      await row.getByRole("switch", { name: "Use HubSpot" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect((await page.textContent("body")) ?? "").not.toContain(FAKE_HUBSPOT_TOKEN);
    await page.close();
  });

  it("AC-F048-4 an import says how many domains it added, or that HubSpot refused the token", async () => {
    const page = await admin.newPage();
    await answerImport(stack, page);
    await openCrm(stack, page);
    await runImport(page);
    await page
      .getByText("Company domains added: 14. Already listed: 2. Not a domain: 1.")
      .waitFor();
    await page.unrouteAll();
    await answerImport(stack, page, 422, {
      error: {
        code: "crm.key_refused",
        kind: "permanent",
        message: "HubSpot refused the key.",
        details: {},
        correlationId: "cor_01E2ECRM00000000000000000",
      },
    });
    await runImport(page);
    await page.getByText("HubSpot refused the token.", { exact: false }).waitFor();
    await page.close();
  });

  it("AC-F048-4 removing the token stops HubSpot until a new one is saved", async () => {
    const page = await admin.newPage();
    await openCrm(stack, page);
    const row = page.getByRole("listitem", { name: "HubSpot" });
    await row.getByRole("button", { name: "Forget the key for HubSpot" }).click();
    await page.getByRole("button", { name: "Forget key" }).click();
    await row.getByText("Needs a key").waitFor();
    await page.reload();
    await page
      .getByRole("listitem", { name: "HubSpot" })
      .getByText("On, but it does not run until you add this workspace's own key.")
      .waitFor();
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280]) {
        const page = await admin.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await page.goto(`${stack.appOrigin}/settings/crm`);
        await page.getByRole("switch", { name: "Use HubSpot" }).waitFor();
        const label = `${theme} ${String(width)}`;
        expect(await axeViolations(page), label).toEqual([]);
        expect(await scrollsSideways(page), label).toBe(false);
        await page.close();
      }
  });
});
