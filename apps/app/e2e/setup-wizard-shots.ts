/**
 * The setup wizard's screenshots (T-091, CR-114, D-024): every step of a
 * fresh instance's setup, light and dark at 375, 834 and 1280 px, to
 * docs/screenshots/setup/. Setup changes the instance as it goes, so the
 * steps are shot in order while the owner's browser walks them: welcome,
 * the setup code, the vault key and BuildBase (each with the code entered
 * again on a fresh page), the first admin's sign-in once BuildBase is saved
 * (and someone signed in without the code), the webhook before and after
 * its secret and BuildBase's first delivery, the AI agents step, and the
 * finished page.
 * `pnpm screenshots` saves them with every screen; `node
 * e2e/setup-wizard-shots.ts` (from apps/app) saves only these, on a stack of
 * its own.
 */
import { BRAND } from "@ce/brand";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import {
  continueSetup,
  enterSetupCode,
  fillBuildBase,
  saveWebhookSecret,
  signInAsAdmin,
  toBuildBase,
} from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

export const SETUP_WIDTHS = [375, 834, 1280] as const;

/** Opens a page in `contextFor()`'s context at each width and theme, brings it to the state, saves it. */
export type ShootIn = (
  state: string,
  contextFor: () => Promise<BrowserContext>,
  open: (page: Page) => Promise<void>,
) => Promise<void>;

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name }).waitFor();

/** Shoots every step of setup on a fresh `stack`; answers the owner's (instance admin's) browser. */
export async function shootSetupWizard(
  stack: Stack,
  browser: Browser,
  shoot: ShootIn,
): Promise<BrowserContext> {
  const fresh = () => browser.newContext();
  await shoot("welcome", fresh, async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, `Let's set up ${BRAND.name}`);
  });
  await shoot("code", fresh, async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await page.getByRole("button", { name: "Start setup" }).click();
    await heading(page, "Prove you own this server");
  });
  await shoot("vault", fresh, async (page) => {
    await enterSetupCode(stack, page);
    await page.getByText("Code accepted.").waitFor();
    await continueSetup(page);
    await page.getByText("MASTER_KEY opens the vault.").waitFor();
  });
  await shoot("buildbase", fresh, async (page) => {
    await enterSetupCode(stack, page);
    await toBuildBase(page);
  });

  // The owner saves BuildBase's details.
  const owner = await browser.newContext();
  const walk = await owner.newPage();
  await enterSetupCode(stack, walk);
  await toBuildBase(walk);
  await fillBuildBase(stack, walk);
  await walk.getByText("BuildBase is connected.").first().waitFor();
  await shoot("admin", fresh, async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Become the first admin");
  });
  // Someone signed in without the code is asked for it before becoming admin.
  await shoot("claim", fresh, async (page) => {
    await page.goto(`${stack.appOrigin}/inbox`);
    await page.getByRole("button", { name: "Continue to sign in" }).click();
    await heading(page, "Inbox");
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Enter the setup code to become the admin");
  });

  // The owner signs in from the browser that entered the code.
  await signInAsAdmin(walk);
  const asOwner = () => Promise.resolve(owner);
  await shoot("webhook", asOwner, async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Keep workspaces in sync");
  });
  await saveWebhookSecret(walk, stack.buildbase.config.webhookSecret);
  const team = [...stack.buildbase.state.workspaces.values()][0];
  await stack.buildbase.webhooks.send(
    `${stack.apiOrigin}/v1/webhooks/buildbase`,
    "workspace.created",
    { workspace: team },
  );
  await walk.close();
  await shoot("agents", asOwner, async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Optional: let AI agents connect");
  });
  await shoot("webhook-saved", asOwner, async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Optional: let AI agents connect");
    await page.getByRole("button", { name: "Back" }).click();
    await heading(page, "Keep workspaces in sync");
    await page.getByText(/^Last event received /).waitFor();
  });
  await shoot("done", asOwner, async (page) => {
    // Past the optional AI agents step, as Skip for now remembers it in this browser.
    await page.addInitScript(() => {
      window.localStorage.setItem("ce-setup-agents-skipped", "1");
    });
    await page.goto(`${stack.appOrigin}/setup`);
    await heading(page, "Your instance is ready");
    await page
      .getByRole("region", { name: "Health check" })
      .getByText("Testing", { exact: true })
      .first()
      .waitFor({ state: "detached" });
  });
  return owner;
}

const OUT = fileURLToPath(new URL("../../../docs/screenshots/setup", import.meta.url));
const THEMES = ["light", "dark"] as const;
const HEIGHT = 900;

/** Run on its own: a fresh stack, then only the setup wizard's screenshots. */
async function main(): Promise<void> {
  const stack = await startStack();
  const browser = await chromium.launch();
  try {
    mkdirSync(OUT, { recursive: true });
    const saved: string[] = [];
    await shootSetupWizard(stack, browser, async (state, contextFor, open) => {
      for (const theme of THEMES)
        for (const width of SETUP_WIDTHS) {
          const context = await contextFor();
          const page = await context.newPage();
          await page.setViewportSize({ width, height: HEIGHT });
          await page.addInitScript((choice) => {
            window.localStorage.setItem("ce-theme", choice);
          }, theme);
          await open(page);
          await page.waitForFunction(() =>
            document.getAnimations().every((animation) => animation.playState !== "running"),
          );
          const name = `${state}-${String(width)}-${theme}.png`;
          await page.screenshot({ path: join(OUT, name), fullPage: true });
          saved.push(`docs/screenshots/setup/${name}`);
          await page.close();
        }
    });
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
