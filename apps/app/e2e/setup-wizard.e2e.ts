/**
 * The first-run setup wizard in Chromium (T-091, CR-114) against the real
 * API Worker, the App Worker and the fake BuildBase: a fresh instance set up
 * step by step (the setup code from the API's logs, the vault key,
 * BuildBase, the first admin, the webhook with BuildBase's own delivery as
 * its live status, the AI agents' client) to the finished page's health
 * check; where it resumes after a reload; and every step under axe with no
 * sideways scroll and 44 px targets at 375, 834 and 1280 px in both themes.
 * Fake values only.
 */
import { BRAND } from "@ce/brand";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import {
  continueSetup,
  enterSetupCode,
  fillBuildBase,
  saveWebhookSecret,
  signInAsAdmin,
  toBuildBase,
} from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";
import { TARGETS, touchBelowDesktop } from "./targets.ts";

const WIDTHS = [375, 834, 1280] as const;
const THEMES = ["light", "dark"] as const;
const AGENT_CLIENT_ID = "agent-client-e2e";
const AGENT_SECRET = "fake-agent-secret-e2e-4b1d";

let stack: Stack;
let browser: Browser;
let owner: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  owner = await browser.newContext();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

/** Controls a person taps that are under the target size (44 px on touch, 24 px with a mouse): none on the wizard. */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(({ touch, fine }) => {
    const min = matchMedia("(pointer: coarse)").matches ? touch : fine;
    const controls = document.querySelectorAll<HTMLElement>(
      ".ce-wizard button, .ce-wizard a, .ce-wizard summary, .ce-wizard input",
    );
    return [...controls]
      .filter((control) => control.offsetParent !== null)
      .filter((control) => control.getBoundingClientRect().height < min)
      .map((control) => `${control.tagName} ${control.textContent}`.trim());
  }, TARGETS);
}

async function checkLayout(page: Page, name: string): Promise<void> {
  expect(await axeViolations(page), name).toEqual([]);
  expect(await scrollsSideways(page), name).toBe(false);
  expect(await smallTargets(page), name).toEqual([]);
}

async function themed(context: BrowserContext, width: number, theme: string): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 900 });
  await touchBelowDesktop(page, width);
  await page.addInitScript((choice) => {
    window.localStorage.setItem("ce-theme", choice);
  }, theme);
  return page;
}

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name }).waitFor();

describe("before setup", () => {
  for (const theme of THEMES)
    for (const width of WIDTHS)
      it(`CL-UI-05 CL-UI-06 T-091 the welcome and the setup code step pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const context = await browser.newContext();
        const page = await themed(context, width, theme);
        await page.goto(`${stack.appOrigin}/setup`);
        await heading(page, `Let's set up ${BRAND.name}`);
        await checkLayout(page, "welcome");
        await page.getByRole("button", { name: "Start setup" }).click();
        await heading(page, "Prove you own this server");
        await checkLayout(page, "code");
        if (width < 1200) {
          const bar = page.getByRole("progressbar", { name: "Setup progress" });
          expect(await bar.getAttribute("aria-valuenow")).toBe("1");
          expect(await page.getByRole("navigation", { name: "Setup steps" }).isVisible()).toBe(
            false,
          );
        } else {
          expect(await page.getByRole("progressbar").count()).toBe(0);
          expect(await page.getByRole("navigation", { name: "Setup steps" }).isVisible()).toBe(
            true,
          );
        }
        if (width < 834) {
          // The footer stays in reach at the bottom of a phone's screen.
          const footer = await page.locator(".ce-wizard__foot").boundingBox();
          expect((footer?.y ?? 0) + (footer?.height ?? 0)).toBeLessThanOrEqual(900);
        }
        await context.close();
      });
});

describe("the setup wizard", () => {
  it("T-091 a fresh instance is set up step by step, resumes where it was left, and ends on a passing health check", async () => {
    const page = await owner.newPage();
    await enterSetupCode(stack, page);
    await toBuildBase(page);
    // The redirect URL to register is this app's own sign-in address.
    await page.getByText(`${stack.appOrigin}/sign-in`, { exact: true }).waitFor();
    await fillBuildBase(stack, page);
    await signInAsAdmin(page);

    // A reload resumes at the first step not done, the earlier ones done.
    await page.reload();
    await heading(page, "Keep workspaces in sync");
    const steps = page.getByRole("navigation", { name: "Setup steps" });
    expect(await steps.locator('[data-state="done"]').count()).toBe(4);
    await page.getByText(`${stack.apiOrigin}/v1/webhooks/buildbase`, { exact: true }).waitFor();

    await saveWebhookSecret(page, stack.buildbase.config.webhookSecret);
    await page.getByText(/^Existing workspaces checked: /).waitFor();
    // Live status: waiting, or when BuildBase's last event was handled (the fake may have sent one).
    await page.getByText(/^(Waiting for BuildBase's first event|Last event received )/).waitFor();
    // BuildBase delivers a workspace event to the URL the page gave.
    const team = [...stack.buildbase.state.workspaces.values()][0];
    const delivered = await stack.buildbase.webhooks.send(
      `${stack.apiOrigin}/v1/webhooks/buildbase`,
      "workspace.created",
      { workspace: team },
    );
    expect(delivered.status).toBe(200);
    await page.getByRole("button", { name: "Check again" }).click();
    await page.getByText(/^Last event received /).waitFor();

    await continueSetup(page);
    await heading(page, "Optional: let AI agents connect");
    await page.getByText(`${stack.apiOrigin}/mcp`, { exact: true }).waitFor();
    await page.getByRole("textbox", { name: "Agent client ID" }).fill(AGENT_CLIENT_ID);
    await page.getByLabel("Agent client secret", { exact: true }).fill(AGENT_SECRET);
    await page.getByRole("button", { name: "Save agent client" }).click();
    await page
      .getByText(`Agent client ${AGENT_CLIENT_ID}, secret ••••${AGENT_SECRET.slice(-4)}.`)
      .waitFor();
    await page.getByRole("button", { name: "Finish setup" }).click();

    await heading(page, "Your instance is ready");
    const health = page.getByRole("region", { name: "Health check" });
    await expect
      .poll(() => health.getByText("Testing", { exact: true }).count(), { timeout: 30_000 })
      .toBe(0);
    const rows = await health.getByRole("listitem").allTextContents();
    expect(rows.slice(0, 3)).toEqual([
      "Vault keyPassed",
      "BuildBase sign-inPassed",
      "WebhookPassed",
    ]);
    expect(rows[3]).toMatch(/^Workspaces\d+ in BuildBase$/);
    expect(rows[5]).toBe("MASTER_KEY stored as a secretCheck in Cloudflare");
    const text = (await page.textContent("body")) ?? "";
    for (const secret of [
      stack.buildbase.config.clientSecret,
      stack.buildbase.config.apiToken,
      stack.buildbase.config.webhookSecret,
      AGENT_SECRET,
    ])
      expect(text).not.toContain(secret);

    // Opened again, the finished instance lands on the finished page.
    const again = await owner.newPage();
    await again.goto(`${stack.appOrigin}/setup`);
    await heading(again, "Your instance is ready");
    await again.close();
    await page.close();
  });

  for (const theme of THEMES)
    for (const width of WIDTHS)
      it(`CL-UI-05 CL-UI-06 T-091 every step and the finished page pass axe with no sideways scroll and 44 px targets at ${String(width)}px (${theme})`, async () => {
        const page = await themed(owner, width, theme);
        await page.goto(`${stack.appOrigin}/setup`);
        await heading(page, "Your instance is ready");
        await checkLayout(page, "done");
        await page.getByRole("button", { name: "Review the steps" }).click();
        for (const name of [
          "Prove you own this server",
          "Check the vault key",
          "Connect BuildBase for sign-in",
          "Become the first admin",
          "Keep workspaces in sync",
          "Optional: let AI agents connect",
        ]) {
          await heading(page, name);
          await checkLayout(page, name);
          await page
            .getByRole("button", {
              name: name.startsWith("Optional") ? "Finish setup" : "Continue",
              exact: true,
            })
            .click();
        }
        await heading(page, "Your instance is ready");
        await page.close();
      });
});
