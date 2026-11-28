/**
 * The settings screens in the redesign in Chromium (T-095, CR-114; boards
 * ConnectAgent, MobileAgent, Deployment and Review): against the real API
 * Worker, the App Worker and the fake BuildBase. Connect an agent opens
 * from the navigation in every shape, shows the MCP address and whether
 * agent sign-in is ready from the server, copies the whole address and
 * gives each client's steps; Settings: deployment keeps its Test buttons
 * in each section's head and Test all in the header, its secrets masked;
 * tables are stacked rows on a phone. Every settings screen, Connect an
 * agent and the deployment pass axe with no sideways scroll and 44 px
 * targets at 375, 834 and 1280 px in both themes. Fake values only.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { openDeployment, saveAgentClient, sectionOf, testAll } from "./deployment-shots.ts";
import {
  AGENT_PATH,
  openConnectAgent,
  openSettingsScreen,
  SETTINGS_SCREENS,
  SETTINGS_WIDTHS,
} from "./settings-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";
import { MIN_TARGET_PX } from "./wizards-shots.ts";

const THEMES = ["light", "dark"] as const;
const HEIGHT = 900;
const AGENT_CLIENT_ID = "e2e-layout-agent-client";
const AGENT_CLIENT_SECRET = "fake-agent-secret-layout-e2e-7c1d";
const TEAMMATE = "Sam Seller";
const TEAMMATE_EMAIL = "sam.seller@example.com";

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  admin = await browser.newContext();
  await admin.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: stack.appOrigin,
  });
  const page = await admin.newPage();
  await finishSetup(stack, page);
  await page.close();
  // CR-129: someone else on the founder's workspace, whose values an Owner sets.
  const founders = [...stack.buildbase.state.workspaces.values()].find(
    (workspace) => workspace.name === "Founder workspace",
  );
  if (founders === undefined) throw new Error("the demo has no Founder workspace");
  const sam = stack.buildbase.addUser({ email: TEAMMATE_EMAIL, name: TEAMMATE });
  stack.buildbase.addMember(founders._id, sam._id, "editor");
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

async function sized(width: number, theme: (typeof THEMES)[number] = "light"): Promise<Page> {
  const page = await admin.newPage();
  await page.setViewportSize({ width, height: HEIGHT });
  await page.addInitScript((choice) => {
    window.localStorage.setItem("ce-theme", choice);
  }, theme);
  return page;
}

/** Visible controls on the settings screen (and its sheets) under 44 px tall. */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const controls = document.querySelectorAll<HTMLElement>(
      [".ce-settings", ".ce-drawer__body"]
        .flatMap((scope) => [
          // A switch's, checkbox's or radio's whole label is its target.
          `${scope} button:not([role="switch"], [role="checkbox"], [role="radio"])`,
          `${scope} label.ce-switch`,
          `${scope} label.ce-check`,
          `${scope} a`,
          `${scope} summary`,
          `${scope} input:not([type="radio"], [type="checkbox"])`,
        ])
        .join(", "),
    );
    return [...controls]
      .filter((control) => control.offsetParent !== null)
      .filter((control) => control.getBoundingClientRect().height < min)
      .map((control) => `${control.tagName} ${control.textContent}`.trim());
  }, MIN_TARGET_PX);
}

describe("Connect an agent in the browser", () => {
  it("T-095 opens from the navigation in every shape and is not ready until an agent client is saved", async () => {
    for (const width of SETTINGS_WIDTHS) {
      const page = await sized(width);
      await page.goto(`${stack.appOrigin}/inbox`);
      await page.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
      const menu = page.getByRole("button", { name: "More" });
      if (await menu.isVisible()) {
        await menu.click();
        await page
          .getByRole("dialog", { name: "Menu" })
          .getByRole("link", { name: "Connect an agent" })
          .click();
      } else
        await page
          .getByRole("navigation", { name: "Settings and account" })
          .getByRole("link", { name: "Connect an agent" })
          .click();
      await page.getByRole("heading", { level: 1, name: "Connect an agent" }).waitFor();
      expect(new URL(page.url()).pathname, String(width)).toBe(AGENT_PATH);
      await page.getByText("Agent sign-in not ready").waitFor();
      await page.close();
    }
  });

  it("T-088 T-095 shows the MCP address from the server, copies it whole, and is ready once the agent client is saved", async () => {
    const setup = await sized(1280);
    await openDeployment(stack, setup);
    await saveAgentClient(setup, AGENT_CLIENT_ID, AGENT_CLIENT_SECRET);
    await setup.close();

    const page = await sized(375);
    await openConnectAgent(stack, page);
    await page.getByText("Agent sign-in ready").waitFor();
    const endpoint = `${stack.apiOrigin}/mcp`;
    const address = page.getByRole("group", { name: "MCP address" });
    expect(await address.locator(".sr-only").textContent()).toBe(endpoint);
    // Copy sits beside the address on one line, even at 375 px.
    const copy = address.getByRole("button", { name: "Copy MCP address" });
    const [box, button] = await Promise.all([address.boundingBox(), copy.boundingBox()]);
    if (box === null || button === null) throw new Error("the address is not on screen");
    expect(button.y).toBeGreaterThanOrEqual(box.y);
    expect(button.y + button.height).toBeLessThanOrEqual(box.y + box.height + 1);
    await copy.click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(endpoint);
    // The address is the endpoint itself: it answers its server card.
    expect((await fetch(`${endpoint}/server-card`)).status).toBe(200);

    // Each client's steps; Cursor's mcp.json carries this instance's address.
    await page.getByRole("tab", { name: "Cursor" }).click();
    const panel = page.getByRole("tabpanel");
    const settings = JSON.parse((await panel.locator("pre code").textContent()) ?? "") as unknown;
    expect(settings).toEqual({ mcpServers: { footnote: { url: endpoint } } });
    await page.getByRole("tab", { name: "ChatGPT" }).click();
    await panel.getByText(/turn on Developer mode/).waitFor();
    // Agents never send, launch or approve; on a phone what stays with you folds into a row.
    await page.getByText(/they never send email, launch a campaign or approve anything/).waitFor();
    await page.getByText("Always you, here", { exact: true }).click();
    await page.getByText("Approving and sending a reply.").waitFor();
    await page.close();
  });
});

describe("Settings: deployment in the new layout", () => {
  it("T-095 Test all and its count are in the header, each section's Test in its head; secrets stay masked", async () => {
    const page = await sized(834);
    await openDeployment(stack, page);
    const head = page.locator(".ce-app-page-head");
    await head.getByRole("button", { name: "Test all" }).waitFor();
    const summary = await testAll(page);
    expect(summary).toMatch(/^Passed: \d+\. Failed: \d+\. Not set up: \d+\.$/);
    expect(await head.getByText(summary).count()).toBe(1);
    const mcp = sectionOf(page, "mcp");
    const sectionHead = mcp.locator(".ce-deployment__head");
    await sectionHead.getByRole("button", { name: /^Test AI agents/ }).waitFor();
    await sectionHead.getByText(/agent client e2e-layout-agent-client is saved/).waitFor();
    expect(await page.content()).not.toContain(AGENT_CLIENT_SECRET);
    // From 834 px the BuildBase fields sit in two columns; below, in one.
    const columns = (target: Page) =>
      target
        .getByRole("form", { name: "Web app sign-in (BuildBase)" })
        .evaluate((form) => getComputedStyle(form).gridTemplateColumns.split(" ").length);
    expect(await columns(page)).toBe(2);
    await page.setViewportSize({ width: 375, height: HEIGHT });
    expect(await columns(page)).toBe(1);
    await page.close();
  });

  it("T-095 tables are stacked rows on a phone and keep their columns on a tablet", async () => {
    const page = await sized(1280);
    await openSettingsScreen(stack, page, "/settings/developers", "Developers");
    const form = page.getByRole("form", { name: "Make an API key" });
    await form.getByLabel("Name", { exact: true }).fill("Layout key");
    await form.getByRole("combobox", { name: "Role" }).click();
    await page.getByRole("option", { name: "member", exact: true }).click();
    await form.getByRole("button", { name: "Make key" }).click();
    await page.getByRole("button", { name: "I have saved it" }).click();
    const row = page.getByRole("row").filter({ hasText: "Layout key" });
    await row.waitFor();
    const display = () => row.evaluate((element) => getComputedStyle(element).display);
    await page.setViewportSize({ width: 834, height: HEIGHT });
    expect(await display()).toBe("table-row");
    await page.setViewportSize({ width: 375, height: HEIGHT });
    expect(await display()).toBe("block");
    const wrap = page.locator(".ce-table-wrap").filter({ has: row });
    expect(await wrap.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await row.getByRole("button", { name: "Revoke key Layout key" }).waitFor();
    await page.close();
  });
});

describe("Settings: Attributes in the browser", () => {
  it("CR-129 an Owner defines a member attribute, picks a teammate and sets their value", async () => {
    const page = await sized(1280);
    await openSettingsScreen(stack, page, "/settings/attributes", "Attributes");
    await page.getByRole("button", { name: "Add an attribute" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Title" }).fill("Calendar link");
    await dialog
      .getByRole("textbox", { name: "What it means to the AI" })
      .fill("Offer this link when they want to meet.");
    await dialog.getByRole("combobox", { name: "Kept about" }).click();
    await page.getByRole("option", { name: "A member of your team" }).click();
    await dialog.getByRole("button", { name: "Save attribute" }).click();
    await dialog.waitFor({ state: "detached" });

    await page.getByRole("combobox", { name: "Whose values" }).click();
    await page.getByRole("option", { name: TEAMMATE }).click();
    const theirs = page.getByRole("region", { name: `About ${TEAMMATE}` });
    await theirs.getByRole("button", { name: "Set Calendar link" }).click();
    const value = page.getByRole("dialog");
    await value.getByRole("textbox", { name: "Value" }).fill("https://cal.example/sam");
    await value.getByRole("button", { name: "Save" }).click();
    await theirs.getByText("https://cal.example/sam").waitFor();

    // The Owner's own values are untouched.
    await page.getByRole("combobox", { name: "Whose values" }).click();
    await page.getByRole("option", { name: "You" }).click();
    const mine = page.getByRole("region", { name: "About you" });
    await mine.getByRole("button", { name: "Set Calendar link" }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.close();
  });
});

describe("every settings screen in three shapes", () => {
  for (const theme of THEMES)
    for (const width of SETTINGS_WIDTHS)
      it(`CL-UI-05 CL-UI-06 T-095 settings, each settings screen, Connect an agent and the deployment pass axe with no sideways scroll and 44 px targets at ${String(width)}px (${theme})`, async () => {
        const screens = [
          ...SETTINGS_SCREENS,
          { path: AGENT_PATH, heading: "Connect an agent", state: "connect-agent" },
          { path: "/settings/deployment", heading: "Deployment", state: "deployment" },
        ];
        for (const { path, heading } of screens) {
          const page = await sized(width, theme);
          await openSettingsScreen(stack, page, path, heading);
          if (path === AGENT_PATH) await page.getByRole("group", { name: "MCP address" }).waitFor();
          if (path === "/settings/deployment")
            await page.getByRole("button", { name: "Test all" }).waitFor();
          expect(await axeViolations(page), path).toEqual([]);
          expect(await scrollsSideways(page), path).toBe(false);
          expect(await smallTargets(page), path).toEqual([]);
          await page.close();
        }
      });
});
