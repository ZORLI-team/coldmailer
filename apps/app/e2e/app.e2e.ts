/**
 * The app in Chromium against the real API Worker and the fake BuildBase
 * (e2e/stack.ts): first-run setup, sign-in through BuildBase's hosted page,
 * switching workspace, reloading deep links, and the shell's accessibility
 * in both themes at 375 and 1280px. F-015's testing note and F-011's
 * Playwright sign-in flow.
 */
import { BRAND } from "@ce/brand";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { enterSetupCode, saveWebhookSecret, toBuildBase } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const DIST = join(import.meta.dirname, "..", "dist");
const WEBHOOK_SECRET = "whsec-e2e-value";
/** Set E2E_SCREENSHOTS to a folder to keep a screenshot of each page, theme and width. */
const SCREENSHOTS = process.env["E2E_SCREENSHOTS"];

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

async function fillBuildBase(page: Page, apiToken: string): Promise<void> {
  const form = page.getByRole("form", { name: "Connect BuildBase" });
  const field = (name: string) => form.getByRole("textbox", { name });
  await field("BuildBase API address").fill(stack.buildbase.baseUrl);
  await field("Organisation id").fill(stack.buildbase.config.orgId);
  await field("Auth client id").fill(stack.buildbase.config.clientId);
  await form
    .getByLabel("Auth client secret", { exact: true })
    .fill(stack.buildbase.config.clientSecret);
  await form.getByLabel("Organisation API token", { exact: true }).fill(apiToken);
  await form.getByRole("button", { name: "Test and save" }).click();
}

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  admin = await browser.newContext();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("the static build", () => {
  it("AC-F015-1 pnpm --filter app build produces only static files", () => {
    const built = files(DIST).map((path) => path.slice(DIST.length + 1));
    expect(built).toContain("index.html");
    // `_headers` is Workers static assets' header rules (T-069), not code.
    for (const path of built)
      expect(path, path).toMatch(/\.(html|js|css|svg|woff2|map)$|^_headers$/);
    expect(built.some((path) => /_worker|functions\//.test(path))).toBe(false);
  });

  it("BuildBase's push service worker is served as JavaScript, not the app page", async () => {
    const answer = await fetch(`${stack.appOrigin}/push-sw.js`);
    expect(answer.headers.get("content-type")).toMatch(/javascript/);
    expect(await answer.text()).toContain("BuildBase Push Notification Service Worker");
  });

  it("AC-F015-2 no deployment value is baked into the build", () => {
    for (const path of files(DIST)) {
      const text = readFileSync(path, "utf8");
      for (const value of [stack.apiOrigin, stack.buildbase.baseUrl, stack.buildbase.config.orgId])
        expect(text.includes(value), `${path} holds ${value}`).toBe(false);
    }
  });
});

describe("first-run setup in the browser", () => {
  it("AC-F009-1 before setup, every page opens the setup page", async () => {
    const page = await browser.newPage();
    const requested: string[] = [];
    page.on("request", (request) => requested.push(request.url()));
    await page.goto(`${stack.appOrigin}/companies`);
    await page.getByRole("heading", { level: 1, name: `Let's set up ${BRAND.name}` }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/setup");
    expect(requested).toContain(`${stack.appOrigin}/config.json`);
    expect(requested).toContain(`${stack.apiOrigin}/config.json`);
    await page.close();
  });

  it("AC-F009-3 D-024 a stranger who signs in first does not get the instance; only the setup code opens it", async () => {
    const page = await browser.newPage();
    await page.goto(`${stack.appOrigin}/setup`);
    await page.getByRole("button", { name: "Start setup" }).click();
    await page.getByLabel("Setup code", { exact: true }).waitFor();
    const code = await stack.setupCode();
    const body = await (await fetch(`${stack.apiOrigin}/v1/setup/status`)).text();
    expect(body).not.toContain(code);
    expect(JSON.parse(body)).toMatchObject({ access: "setup_code", vaultReady: true });
    await page.getByLabel("Setup code", { exact: true }).fill("AAAAA-BBBBB-CCCCC-DDDDD");
    await page.getByRole("button", { name: "Check code" }).click();
    await page
      .getByRole("alert")
      .getByText(/setup code is wrong/)
      .waitFor();
    await page.close();
  });

  it("AC-F009-2 AC-F009-3 setup code from the logs, BuildBase details tested before saving, then the first person to sign in becomes instance admin", async () => {
    const page = await admin.newPage();
    await enterSetupCode(stack, page, (await stack.setupCode()).toLowerCase());
    await toBuildBase(page);

    await fillBuildBase(page, `${stack.buildbase.config.orgId}:not-the-org-token`);
    const form = page.getByRole("form", { name: "Connect BuildBase" });
    const token = form.getByLabel("Organisation API token", { exact: true });
    await expect.poll(() => token.getAttribute("aria-invalid")).toBe("true");
    expect(
      await form.getByLabel("Organisation id", { exact: true }).getAttribute("aria-invalid"),
    ).toBeNull();
    await fillBuildBase(page, stack.buildbase.config.apiToken);
    await page.getByText("BuildBase is connected.").waitFor();

    // A stranger signing in now, from another browser, does not become admin.
    const stranger = await browser.newContext();
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(`${stack.appOrigin}/inbox`);
    await strangerPage.getByRole("button", { name: "Continue to sign in" }).click();
    await strangerPage.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
    await strangerPage.goto(`${stack.appOrigin}/setup`);
    await strangerPage
      .getByRole("heading", { name: "Enter the setup code to become the admin" })
      .waitFor();
    await stranger.close();

    await page.getByRole("button", { name: "Continue to sign in" }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Keep workspaces in sync" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/setup");

    await saveWebhookSecret(page, WEBHOOK_SECRET);
    const checklist = page.getByRole("navigation", { name: "Setup steps" });
    expect(await checklist.locator('[data-state="done"]').count()).toBe(5);

    const retired = await fetch(`${stack.apiOrigin}/v1/setup/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: await stack.setupCode() }),
    });
    expect(retired.status).toBe(403);
    expect(((await retired.json()) as { error: { code: string } }).error.code).toBe(
      "setup.token_retired",
    );
    expect(stack.apiOutput().match(/"setupCode"/g)).toHaveLength(1);
    await page.close();
  });
});

describe("signed in", () => {
  it("AC-F011-1 AC-F015-3 a signed-out visitor signs in through BuildBase and lands on the deep link", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("heading", { name: `Sign in to ${BRAND.name}` }).waitFor();
    expect(new URL(page.url()).searchParams.get("redirect")).toBe("/settings");
    await page.getByRole("button", { name: "Continue to sign in" }).click();
    await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/settings");
    const cookie = (await context.cookies(stack.apiOrigin)).find(
      (c) => c.name === "__Host-ce_session",
    );
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
    expect(await page.evaluate(() => document.cookie)).not.toContain("ce_session");
    await context.close();
  });

  it("AC-F015-1 a deep link reloads through the SPA fallback, inside the shell", async () => {
    const page = await admin.newPage();
    await page.goto(`${stack.appOrigin}/personas`);
    await page.getByRole("heading", { level: 1, name: "Personas" }).waitFor();
    await page.reload();
    await page.getByRole("heading", { level: 1, name: "Personas" }).waitFor();
    expect(
      await page.getByRole("navigation", { name: "Main" }).getByRole("link").allTextContents(),
    ).toEqual([
      // Home first since T-092 (CR-114); Sequences and Offers since CR-123 (UI-12); in groups since CR-155.
      "Home",
      "Inbox",
      "Review",
      "Campaigns",
      "Results",
      "Companies",
      "Personas",
      "Offers",
      "Sequences",
      "Mailboxes",
      "Sending domains",
      "Do not contact",
    ]);
    const raw = await fetch(`${stack.appOrigin}/companies/co_01/people`);
    expect(raw.status).toBe(200);
    expect(await raw.text()).toContain('<div id="root"></div>');
    // T-069: no other site may frame the app, and content types are not guessed.
    expect(raw.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(raw.headers.get("x-frame-options")).toBe("DENY");
    expect(raw.headers.get("x-content-type-options")).toBe("nosniff");
    await page.close();
  });

  it("AC-F015-5 switching workspace names the new workspace on API requests", async () => {
    const page = await admin.newPage();
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("button", { name: /Founder workspace Switch workspace/ }).click();
    const team = [...stack.buildbase.state.workspaces.values()].find(
      (ws) => ws.name === "Team workspace",
    );
    const sent = page.waitForRequest(
      (request) =>
        request.url().startsWith(stack.apiOrigin) &&
        request.headers()["x-workspace-id"] === team?._id,
    );
    // BuildBase's own switcher dialog (D-002): the other workspace's "Switch to".
    const dialog = page.getByRole("dialog", { name: "Switch Workspace" });
    await dialog.getByRole("button", { name: "Switch to" }).first().click();
    await page.getByRole("button", { name: /Team workspace Switch workspace/ }).waitFor();
    await sent;
    await page.close();
  });

  it("AC-F015-4 settings open BuildBase's pre-built screens", async () => {
    const page = await admin.newPage();
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("button", { name: "Open Profile" }).click();
    await page.getByRole("dialog").first().waitFor();
    if (SCREENSHOTS !== undefined)
      await page.screenshot({ path: join(SCREENSHOTS, "profile.png") });
    await page.keyboard.press("Escape");
    await page.close();
  });

  it("signs out through BuildBase and the API", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page.getByRole("button", { name: "Continue to sign in" }).click();
    await page.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
    await page.getByRole("button", { name: /founder@example.com/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: `Sign in to ${BRAND.name}` }).waitFor();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page.getByRole("heading", { name: `Sign in to ${BRAND.name}` }).waitFor();
    await context.close();
  });
});

describe("accessibility and layout", () => {
  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 the shell, settings and setup pass axe with no sideways scroll at ${width}px (${theme})`, async () => {
        const page = await admin.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        for (const [path, heading] of [
          ["/inbox", "Inbox"],
          ["/settings", "Settings"],
          ["/setup", "Optional: let AI agents connect"],
        ] as const) {
          await page.goto(`${stack.appOrigin}${path}`);
          await page.getByRole("heading", { level: 1, name: heading }).waitFor();
          if (path !== "/setup")
            await page
              .getByRole("button", { name: width < 834 ? "More" : /Switch workspace/ })
              .waitFor();
          expect(await page.evaluate(() => document.documentElement.dataset["theme"])).toBe(theme);
          expect(await axeViolations(page), path).toEqual([]);
          expect(await scrollsSideways(page), path).toBe(false);
          if (SCREENSHOTS !== undefined)
            await page.screenshot({
              path: join(SCREENSHOTS, `${path.slice(1)}-${width}-${theme}.png`),
              fullPage: true,
            });
        }
        if (width < 834) {
          await page.goto(`${stack.appOrigin}/inbox`);
          await page.getByRole("button", { name: "More" }).click();
          await page
            .getByRole("dialog", { name: "Menu" })
            .getByRole("link", { name: "Results" })
            .click();
          await page.getByRole("heading", { level: 1, name: "Results" }).waitFor();
        }
        await page.close();
      });
});
