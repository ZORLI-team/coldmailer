/**
 * T-079's browser checks of Settings: discovery, Settings: contact finding
 * and "Find companies" (CR-071, CR-074): in Chromium against the real API
 * Worker and the fake BuildBase, with the demo seeded. Every provider starts
 * off and the import screen says how to turn one on; the first admin turns
 * Exa, Hunter and ZeroBounce on with fake keys, which come back only masked;
 * the address rules are saved; a search's suggestions are answered in the
 * browser (no discovery provider is ever called) and the picked ones are
 * imported from discovery by the real API. The screens pass axe at 375 and
 * 1280 px in both themes without scrolling sideways.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import {
  answerSearch,
  FAKE_KEYS,
  openSettings,
  turnOnProvider,
} from "./settings-providers-shots.ts";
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

async function openImport(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/companies/import`);
  await page.getByRole("heading", { level: 1, name: "Import companies" }).waitFor();
}

describe("Outside providers in the browser", () => {
  it("AC-F036-3 every provider is off at first, and Find companies says how to turn one on", async () => {
    const page = await admin.newPage();
    await openImport(page);
    const panel = page.getByRole("region", { name: "Find companies" });
    await panel.getByText("No discovery provider is on").waitFor();
    await panel.getByRole("link", { name: "Open discovery settings" }).click();
    await page.getByRole("heading", { level: 1, name: "Discovery" }).waitFor();
    const exa = page.getByRole("listitem", { name: "Exa" });
    await exa.getByText("Off. No key yet.").waitFor();
    await openSettings(stack, page, "Open contact finding", "Contact finding");
    for (const name of ["Hunter", "ZeroBounce"])
      await page.getByRole("listitem", { name }).getByText("Off. No key yet.").waitFor();
    await page.close();
  });

  it("AC-F036-3 AC-F039-2 the admin turns providers on with the workspace's own keys, shown only masked", async () => {
    const page = await admin.newPage();
    await openSettings(stack, page, "Open discovery", "Discovery");
    await turnOnProvider(page, "Exa", FAKE_KEYS.exa);
    await openSettings(stack, page, "Open contact finding", "Contact finding");
    await turnOnProvider(page, "Hunter", FAKE_KEYS.hunter);
    await turnOnProvider(page, "ZeroBounce", FAKE_KEYS.zerobounce);
    await page.reload();
    for (const [name, key] of [
      ["Hunter", FAKE_KEYS.hunter],
      ["ZeroBounce", FAKE_KEYS.zerobounce],
    ] as const)
      await page
        .getByRole("listitem", { name })
        .getByText(`On, with this workspace's key ••••${key.slice(-4)}.`)
        .waitFor();
    const text = (await page.textContent("body")) ?? "";
    for (const key of Object.values(FAKE_KEYS)) expect(text).not.toContain(key);
    await page.close();
  });

  it("AC-F039-3 risky and free mail addresses are allowed only by choice, and the choice is kept", async () => {
    const page = await admin.newPage();
    await openSettings(stack, page, "Open contact finding", "Contact finding");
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

  it("AC-F036-3 Find companies searches Exa and imports the picked suggestions from discovery", async () => {
    const page = await admin.newPage();
    await answerSearch(stack, page);
    await openImport(page);
    const panel = page.getByRole("region", { name: "Find companies" });
    await panel.getByLabel("Companies like", { exact: true }).fill("UK agencies on retainers");
    await panel.getByRole("button", { name: "Search Exa" }).click();
    await panel.getByText("Already in this workspace").waitFor();
    await panel.getByRole("button", { name: "Check 2 picked companies" }).click();
    await page.getByRole("region", { name: "What the import adds and skips" }).waitFor();
    await page.getByRole("button", { name: "Import 2 companies" }).click();
    await page.getByText("Import finished").waitFor();
    await page.goto(`${stack.appOrigin}/companies`);
    await page.getByRole("row").filter({ hasText: "paperplane.example" }).first().waitFor();
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the screens pass axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280])
        for (const path of [
          "/settings/discovery",
          "/settings/contact-finding",
          "/companies/import",
        ]) {
          const page = await admin.newPage();
          await page.setViewportSize({ width, height: 900 });
          await page.addInitScript((choice) => {
            window.localStorage.setItem("ce-theme", choice);
          }, theme);
          await page.goto(`${stack.appOrigin}${path}`);
          await page.getByRole("heading", { level: 1 }).waitFor();
          await page.getByRole("switch").or(page.getByLabel("Companies like")).first().waitFor();
          const label = `${path} ${theme} ${String(width)}`;
          expect(await axeViolations(page), label).toEqual([]);
          expect(await scrollsSideways(page), label).toBe(false);
          await page.close();
        }
  });
});
