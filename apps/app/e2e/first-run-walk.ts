/**
 * The first-run walkthrough (CR-126): the real flow as two people, in
 * Chromium against a fresh stack, with a screenshot at every step at 375
 * and 1280 px (light) to docs/screenshots/walkthrough/. (a) The first
 * admin: setup, sign-in, Home, then each Home step's screen in order,
 * Connect an agent, and Home once the demo has filled the steps. (b) A
 * member invited to the team workspace, signing in for the first time.
 * (c) Someone signed in with no workspace yet. Run from apps/app:
 * `node e2e/first-run-walk.ts`; with WALK_TEXT=<folder>, the words each
 * screen shows at 1280 px are saved there too, for the review
 * (docs/reviews/2026-11-27-first-run-walkthrough.md). Nothing outside
 * localhost is reached.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext, type Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openHome } from "./home-flow.ts";
import {
  enterSetupCode,
  fillBuildBase,
  saveWebhookSecret,
  signInAsAdmin,
  toBuildBase,
} from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const OUT = fileURLToPath(new URL("../../../docs/screenshots/walkthrough", import.meta.url));
const WIDTHS = [375, 1280] as const;
const TEXT = process.env["WALK_TEXT"];
const HEIGHT = 900;
/** Long enough for the workspace list to answer before the shot. */
const SETTLE_MS = 3000;
const MEMBER = "reviewer@example.com";
const NEWCOMER = "newcomer@example.com";

type Open = (page: Page) => Promise<void>;

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name }).first().waitFor();

/** The shell is drawn: the workspace switcher or the phone's menu. */
const shell = (page: Page) =>
  page
    .getByRole("button", { name: /^(More|Menu)$|Switch workspace/ })
    .first()
    .waitFor();

/** A screen of the app, once its heading and the shell are on the page. */
function screen(stack: Stack, path: string, title: string | RegExp): Open {
  return async (page) => {
    await page.goto(`${stack.appOrigin}${path}`);
    await heading(page, title);
    await shell(page);
  };
}

function walker(saved: string[]) {
  return async (context: BrowserContext, name: string, open: Open): Promise<void> => {
    for (const width of WIDTHS) {
      const page = await context.newPage();
      await page.setViewportSize({ width, height: HEIGHT });
      await page.addInitScript(() => {
        window.localStorage.setItem("ce-theme", "light");
      });
      await open(page);
      await page.waitForFunction(() =>
        document.getAnimations().every((animation) => animation.playState !== "running"),
      );
      const file = `${name}-${String(width)}`;
      await page.screenshot({ path: join(OUT, `${file}.png`), fullPage: true });
      if (width === 1280 && TEXT !== undefined)
        writeFileSync(join(TEXT, `${file}.txt`), await page.locator("body").innerText());
      saved.push(`docs/screenshots/walkthrough/${file}.png`);
      await page.close();
    }
  };
}

/** Signs `email` in through the fake BuildBase's hosted page. */
async function signInAs(stack: Stack, context: BrowserContext, email: string): Promise<void> {
  await context.route(`${stack.buildbase.baseUrl}/sign-in?**`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("user", email);
    return route.continue({ url: url.toString() });
  });
  const page = await context.newPage();
  await page.goto(`${stack.appOrigin}/`);
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.getByRole("heading", { level: 1, name: /set up|Welcome|workspace/ }).waitFor();
  await page.close();
}

async function walkAdmin(stack: Stack, admin: BrowserContext, shoot: ReturnType<typeof walker>) {
  const fresh = async (open: Open) => {
    const page = await admin.newPage();
    await open(page);
    await page.close();
  };
  await shoot(admin, "a01-setup-welcome", async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, /set up/);
  });
  await fresh(async (page) => {
    await enterSetupCode(stack, page);
    await toBuildBase(page);
  });
  await shoot(admin, "a02-setup-buildbase", async (page) => {
    await enterSetupCode(stack, page);
    await toBuildBase(page);
  });
  await fresh(async (page) => {
    await enterSetupCode(stack, page);
    await toBuildBase(page);
    await fillBuildBase(stack, page);
    await signInAsAdmin(page);
  });
  await shoot(admin, "a03-setup-webhook", async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Keep workspaces in sync");
  });
  await fresh(async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Keep workspaces in sync");
    await saveWebhookSecret(page, stack.buildbase.config.webhookSecret);
  });
  const team = [...stack.buildbase.state.workspaces.values()];
  for (const workspace of team)
    await stack.buildbase.webhooks.send(
      `${stack.apiOrigin}/v1/webhooks/buildbase`,
      "workspace.created",
      { workspace },
    );
  await shoot(admin, "a04-setup-agents", async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Optional: let AI agents connect");
  });
  await shoot(admin, "a05-setup-done", async (page) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("ce-setup-agents-skipped", "1");
    });
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Your instance is ready");
  });
  await shoot(admin, "a06-home-fresh", (page) => openHome(stack, page));
  const steps: readonly (readonly [string, string, string | RegExp])[] = [
    ["a07-mailbox", "/mailboxes/connect", /mailbox/i],
    ["a07b-provider-apps", "/settings/provider-apps", "Provider apps"],
    ["a08-domain", "/mailboxes/domains", /domain/i],
    ["a09-offer", "/offers/new", /./],
    ["a10-persona", "/personas/new", /./],
    ["a11-sequence", "/sequences/new", /./],
    ["a12-companies", "/companies/import", /./],
    ["a13-review", "/review", /./],
    ["a14-campaign", "/campaigns/new", /./],
    ["a15-inbox", "/inbox", "Inbox"],
    ["a16-connect-agent", "/settings/connect-agent", "Connect an agent"],
  ];
  for (const [name, path, title] of steps) await shoot(admin, name, screen(stack, path, title));
  // Leaving the app for Google Cloud: the redirect URI to copy and the console guide.
  await shoot(admin, "a07c-provider-app-add", async (page) => {
    await screen(stack, "/settings/provider-apps", "Provider apps")(page);
    await page.getByRole("button", { name: "Add a provider app" }).click();
    await page.getByRole("button", { name: "Copy the redirect URI" }).waitFor();
  });
  seedDemoDatabase(stack);
  await shoot(admin, "a17-home-demo", (page) => openHome(stack, page));
  for (const [name, path, title] of [
    ["a18-persona-demo", "/personas", /./],
    ["a19-review-demo", "/review", /./],
    ["a20-campaigns-demo", "/campaigns", /./],
    ["a21-inbox-demo", "/inbox", "Inbox"],
  ] as const)
    await shoot(admin, name, screen(stack, path, title));
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const stack = await startStack();
  const browser = await chromium.launch();
  const saved: string[] = [];
  const shoot = walker(saved);
  try {
    const admin = await browser.newContext();
    await walkAdmin(stack, admin, shoot);
    const member = await browser.newContext();
    await shoot(member, "b01-member-sign-in", async (page) => {
      await page.goto(`${stack.appOrigin}/`);
      await heading(page, /Sign in/);
    });
    await signInAs(stack, member, MEMBER);
    await shoot(member, "b02-member-home", async (page) => {
      await screen(stack, "/", /./)(page);
      await heading(page, /You.re set up|Welcome/);
    });
    await shoot(member, "b03-member-review", screen(stack, "/review", /./));
    await shoot(member, "b04-member-agent", screen(stack, "/settings/connect-agent", /./));
    // Someone signed in to an organisation with no workspace of theirs yet.
    stack.buildbase.addUser({ email: NEWCOMER, name: "Nia Newcomer" });
    const newcomer = await browser.newContext();
    await signInAs(stack, newcomer, NEWCOMER);
    await shoot(newcomer, "c01-no-workspace", async (page) => {
      await page.goto(`${stack.appOrigin}/`);
      await heading(page, /./);
      await page.waitForTimeout(SETTLE_MS);
    });
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
