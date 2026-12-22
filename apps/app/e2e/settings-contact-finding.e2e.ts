/**
 * T-079's browser checks of Settings: contact finding (CR-074): in Chromium
 * against the real API Worker and the fake BuildBase, with the demo seeded.
 * The address rules are saved and kept. It and the import screen pass axe at
 * 375 and 1280 px in both themes without scrolling sideways.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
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
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("Settings: contact finding in the browser", () => {
  it("AC-F039-3 risky and free mail addresses are allowed only by choice, and the choice is kept", async () => {
    const page = await admin.newPage();
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("link", { name: "Open contact finding" }).click();
    await page.getByRole("heading", { level: 1, name: "Contact finding" }).waitFor();
    const risky = page.getByRole("switch", { name: "Enrol risky addresses" });
    expect(await risky.getAttribute("aria-checked")).toBe("false");
    await risky.click();
    await page.getByText("Risky addresses can be enrolled.").waitFor();
    await page.reload();
    await page.getByRole("heading", { level: 1, name: "Contact finding" }).waitFor();
    await page.getByRole("switch", { name: "Enrol risky addresses", checked: true }).waitFor();
    expect(
      await page
        .getByRole("switch", { name: "Enrol free mail addresses" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the screens pass axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280])
        for (const path of ["/settings/contact-finding", "/companies/import"]) {
          const page = await admin.newPage();
          await page.setViewportSize({ width, height: 900 });
          await page.addInitScript((choice) => {
            window.localStorage.setItem("ce-theme", choice);
          }, theme);
          await page.goto(`${stack.appOrigin}${path}`);
          await page.getByRole("heading", { level: 1 }).waitFor();
          await page
            .locator("main")
            .getByRole("switch")
            .or(page.getByRole("radio"))
            .first()
            .waitFor();
          const label = `${path} ${theme} ${String(width)}`;
          expect(await axeViolations(page), label).toEqual([]);
          expect(await scrollsSideways(page), label).toBe(false);
          await page.close();
        }
  });
});
