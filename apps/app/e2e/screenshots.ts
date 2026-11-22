/**
 * `pnpm screenshots` (scripts/screenshots.mjs starts this file): every app screen, light and
 * dark at 375 and 1280 px (the redesigned screens also at 834 px), to docs/screenshots/<screen>/
 * (D-024), from the browser checks'
 * local stack (`stack.ts`, every value fake and made per run), after setup with the code
 * from the API's logs and sign-in (Chromium, PNG at device scale 1).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext, type Page } from "playwright";
import { shootCampaigns } from "./campaigns-shots.ts";
import { shootCompanies } from "./companies-shots.ts";
import { shootDevelopers } from "./developers-shots.ts";
import { shootInbox } from "./inbox-shots.ts";
import { shootMailboxes } from "./mailboxes-shots.ts";
import { shootModels } from "./models-shots.ts";
import { shootOffers } from "./offers-shots.ts";
import { shootPersonas } from "./personas-shots.ts";
import { RESEARCH_WIDTHS, shootResearch } from "./research-shots.ts";
import { RESPONSIVE_WIDTHS } from "./responsive-shots.ts";
import { shootResults } from "./results-shots.ts";
import { shootReview } from "./review-shots.ts";
import { shootSendingDomains } from "./sending-domains-shots.ts";
import { shootSequences } from "./sequences-shots.ts";
import { shootSettings } from "./settings-shots.ts";
import { shootCrm } from "./settings-crm-shots.ts";
import { shootSettingsProviders } from "./settings-providers-shots.ts";
import { SETUP_WIDTHS, shootSetupWizard } from "./setup-wizard-shots.ts";
import { shootHomeDemo, shootHomeStart } from "./home-shots.ts";
import { openNavigationMenu, shootShell, type ShootAt } from "./shell-shots.ts";
import { startStack } from "./stack.ts";
import { shootTemplates } from "./templates-shots.ts";
import { shootTrackingDomains } from "./tracking-domains-shots.ts";
import { shootUnsubscribe } from "./unsubscribe-shots.ts";
import { shootCampaignWizard, shootMailboxWizard } from "./wizards-shots.ts";

const OUT = fileURLToPath(new URL("../../../docs/screenshots", import.meta.url));
const THEMES = ["light", "dark"] as const;
const WIDTHS = [375, 1280];
const HEIGHT = 900;
// The inbox is not here: inbox-shots.ts names each of its states (list-*, thread-*), CR-118.
const SECTIONS = ["companies", "campaigns", "personas", "mailboxes"];
const ERRORS = ["401", "403", "404", "500", "503"];
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const EXPIRY_NOTICE_DAYS = 23;
const stack = await startStack();
const browser = await chromium.launch();
const saved: string[] = [];

/** Opens a page at each width and theme, lets `open` bring it to the screen, saves it. */
async function shoot(
  contextFor: () => Promise<BrowserContext>,
  screen: string,
  state: string,
  open: (page: Page) => Promise<void>,
  widths: readonly number[] = WIDTHS,
): Promise<void> {
  mkdirSync(join(OUT, screen), { recursive: true });
  for (const theme of THEMES)
    for (const width of widths) {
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
      const name = `${state === "" ? "" : `${state}-`}${String(width)}-${theme}.png`;
      await page.screenshot({ path: join(OUT, screen, name), fullPage: true });
      saved.push(`${screen}/${name}`);
      await page.close();
    }
}

interface ProviderAppInput {
  name: string;
  provider: "Google" | "Microsoft";
  clientId: string;
  secret: string;
  choices: string[];
  expiresOn?: string;
}
/** Matches exactly `text`, so "Google" does not also match "External: any Google account". */
function exactly(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}
async function addProviderApp(page: Page, app: ProviderAppInput): Promise<void> {
  await page.getByRole("button", { name: "Add a provider app" }).click();
  const sheet = page.getByRole("dialog", { name: "Add a provider app" });
  const choose = (label: string) =>
    sheet.locator("label.ce-check", { hasText: exactly(label) }).click();
  await choose(app.provider);
  for (const label of app.choices) await choose(label);
  await sheet.getByLabel("Name", { exact: true }).fill(app.name);
  await sheet.getByLabel("Client id", { exact: true }).fill(app.clientId);
  await sheet.getByLabel("Client secret", { exact: true }).fill(app.secret);
  if (app.expiresOn !== undefined)
    await sheet.getByLabel("Secret expires on (optional)", { exact: true }).fill(app.expiresOn);
  await sheet.getByRole("button", { name: "Add app" }).click();
  await sheet.waitFor({ state: "detached" });
  await page.getByRole("row").filter({ hasText: app.name }).waitFor();
}

/**
 * Signs the instance admin in again in the same browser context: the session
 * cookie goes, the rest (the chosen workspace, the theme) stays.
 */
async function signInAgain(context: BrowserContext): Promise<void> {
  await context.clearCookies();
  const page = await context.newPage();
  await page.goto(`${stack.appOrigin}/settings`);
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.waitForURL(`${stack.appOrigin}/settings`);
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.close();
}

try {
  const fresh = () => browser.newContext();
  // First-run setup (T-091): every step of the wizard at 375, 834 and 1280 px, in order.
  const admin = await shootSetupWizard(stack, browser, (state, contextFor, open) =>
    shoot(contextFor, "setup", state, open, SETUP_WIDTHS),
  );
  for (const code of ERRORS)
    await shoot(fresh, "errors", code, async (page) => {
      await page.goto(`${stack.appOrigin}/${code}`);
      await page.getByRole("heading", { level: 1 }).waitFor();
    });
  await shoot(fresh, "start-error", "not-configured", async (page) => {
    await page.route(`${stack.appOrigin}/config.json`, (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "config.not_configured",
            kind: "permanent",
            message: "The app could not find its API.",
            details: { missing: ["API_BASE_URL"] },
            correlationId: "cor_01SCREENSH0TS0000000000000",
          },
        }),
      }),
    );
    await page.goto(`${stack.appOrigin}/`);
    await page.getByRole("heading", { level: 1 }).waitFor();
  });
  await shoot(fresh, "start-error", "unreachable", async (page) => {
    await page.route(`${stack.apiOrigin}/**`, (route) => route.abort());
    await page.goto(`${stack.appOrigin}/`);
    await page.getByRole("heading", { level: 1 }).waitFor();
  });

  const asAdmin = () => Promise.resolve(admin);
  await shoot(fresh, "sign-in", "", async (page) => {
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("heading", { name: "Sign in to Footnote" }).waitFor();
  });
  for (const section of SECTIONS)
    await shoot(asAdmin, section, "", async (page) => {
      await page.goto(`${stack.appOrigin}/${section}`);
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page
        .getByRole("button", { name: /^(More|Menu)$|Switch workspace/ })
        .first()
        .waitFor();
    });
  // Home (T-092): a fresh workspace, before the demo is seeded below.
  const byHome: ShootAt = (state, widths, open) => shoot(asAdmin, "home", state, open, widths);
  await shootHomeStart(stack, byHome);
  await shoot(asAdmin, "settings", "profile", async (page) => {
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("button", { name: "Open Profile" }).click();
    await page.getByRole("dialog").first().waitFor();
  });
  // Provider apps (F-017): none yet, then the running example's three apps.
  const providerApps = `${stack.appOrigin}/settings/provider-apps`;
  await shoot(asAdmin, "provider-apps", "empty", async (page) => {
    await page.goto(providerApps);
    await page.getByRole("heading", { name: "No provider apps yet" }).waitFor();
  });
  const setupApps = await admin.newPage();
  await setupApps.goto(providerApps);
  await setupApps.getByRole("heading", { name: "No provider apps yet" }).waitFor();
  const expiresOn = new Date(Date.now() + EXPIRY_NOTICE_DAYS * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
  for (const app of [
    {
      name: "Brightside Google",
      provider: "Google",
      clientId: "brightside-mail.apps.googleusercontent.com",
      secret: "GOCSPX-screenshots-fake-4f2a",
      choices: [],
    },
    {
      name: "Client X Google",
      provider: "Google",
      clientId: "client-x-mail.apps.googleusercontent.com",
      secret: "GOCSPX-screenshots-fake-91c0",
      choices: ["External: any Google account", "Testing: Google ends sign-ins after 7 days"],
    },
    {
      name: "Footnote Microsoft",
      provider: "Microsoft",
      clientId: "0b6c3f5e-8f2a-4c1d-9e7b-2a1f3c4d5e6f",
      secret: "fake~screenshots-microsoft-7d1e",
      choices: ["Every workspace on this instance"],
      expiresOn,
    },
  ] satisfies ProviderAppInput[])
    await addProviderApp(setupApps, app);
  await setupApps.close();
  await shoot(asAdmin, "provider-apps", "", async (page) => {
    await page.goto(providerApps);
    await page.getByRole("row").filter({ hasText: "Footnote Microsoft" }).waitFor();
  });
  await shoot(asAdmin, "provider-apps", "add", async (page) => {
    await page.goto(providerApps);
    await page.getByRole("row").filter({ hasText: "Footnote Microsoft" }).waitFor();
    await page.getByRole("button", { name: "Add a provider app" }).click();
    await page.getByRole("dialog", { name: "Add a provider app" }).waitFor();
  });
  // Connect a mailbox (F-018; a wizard since T-093): every step at 375, 834 and 1280 px.
  const wizardPage = await admin.newPage();
  await shootMailboxWizard(stack, wizardPage, (state, widths, open) =>
    shoot(asAdmin, "mailbox-connect", state, open, widths),
  );
  // Sending domains (F-022): the demo's domain failing DMARC, then configured.
  await shootSendingDomains(
    stack,
    () => admin.newPage(),
    (state, open) => shoot(asAdmin, "sending-domains", state, open),
  );
  // Settings: models (F-026): the demo's tasks, spend and keys, then adding a key.
  await shootModels(stack, (state, open) => shoot(asAdmin, "models", state, open));
  // The inbox (F-028, F-030): the demo's replies, a draft to approve, one that needs input.
  // T-094: the inbox, review and campaigns at 375, 834 and 1280 px.
  await shootInbox(stack, (state, open, widths = RESPONSIVE_WIDTHS) =>
    shoot(asAdmin, "inbox", state, open, widths),
  );
  await shootMailboxes(stack, (state, open) => shoot(asAdmin, "mailboxes", state, open));
  await shootSequences(stack, (state, open) => shoot(asAdmin, "sequences", state, open));
  await shootOffers(stack, (screen, state, open) =>
    shoot(asAdmin, screen, state, open, screen === "inbox" ? RESPONSIVE_WIDTHS : WIDTHS),
  );
  await shootPersonas(stack, (state, open) => shoot(asAdmin, "personas", state, open));
  await shootCompanies(stack, (state, open) => shoot(asAdmin, "companies", state, open));
  await shootReview(stack, (state, open) =>
    shoot(asAdmin, "review", state, open, RESPONSIVE_WIDTHS),
  );
  await shootCampaigns(stack, (state, open) =>
    shoot(asAdmin, "campaigns", state, open, RESPONSIVE_WIDTHS),
  );
  // The new campaign wizard (T-093): every step at 375, 834 and 1280 px.
  await shootCampaignWizard(stack, wizardPage, (state, widths, open) =>
    shoot(asAdmin, "campaign-wizard", state, open, widths),
  );
  // Research the rest (CR-121): the persona screen's research section at 375, 834 and 1280 px.
  await shootResearch(stack, wizardPage, (state, open) =>
    shoot(asAdmin, "persona-research", state, open, RESEARCH_WIDTHS),
  );
  await wizardPage.close();
  await shootResults(stack, (state, open) => shoot(asAdmin, "results", state, open));
  const byScreen = (screen: string, state: string, open: (page: Page) => Promise<void>) =>
    shoot(asAdmin, screen, state, open);
  // Saving a key or a secret needs a recent sign-in (AC-F011-4), and the run is older by now.
  await signInAgain(admin);
  await shootSettingsProviders(stack, () => admin.newPage(), byScreen);
  await shootTemplates(stack, byScreen);
  await signInAgain(admin);
  // The settings screens, Connect an agent and the deployment (T-095), at 375, 834 and 1280 px.
  await shootSettings(
    stack,
    () => admin.newPage(),
    (screen, state, widths, open) => shoot(asAdmin, screen, state, open, widths),
  );
  for (const settings of [shootTrackingDomains, shootDevelopers, shootCrm])
    await settings(stack, () => admin.newPage(), byScreen);
  // The unsubscribe page (F-023): asking first, unsubscribed, and a link that does not work.
  await shootUnsubscribe(stack, (state, open) => shoot(fresh, "unsubscribe", state, open));
  await shoot(asAdmin, "navigation", "menu", (page) => openNavigationMenu(stack, page));
  // The shell (T-090): phone, tablet and desktop, at 375, 834 and 1280 px.
  await shootShell(stack, (state, widths, open) => shoot(asAdmin, "shell", state, open, widths));
  // Home (T-092) with the demo seeded.
  await shootHomeDemo(stack, byHome);
  process.stdout.write(`${saved.map((path) => `docs/screenshots/${path}`).join("\n")}\n`);
  process.stdout.write(`saved ${String(saved.length)} screenshots\n`);
} finally {
  await browser.close();
  await stack.close();
}
