/**
 * `pnpm screenshots` (scripts/screenshots.mjs starts this file): every app screen, light and
 * dark at 375 and 1280 px, to docs/screenshots/<screen>/ (D-024), from the browser checks'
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
import { shootMailboxConnect } from "./mailbox-connect-shots.ts";
import { shootMailboxes } from "./mailboxes-shots.ts";
import { shootModels } from "./models-shots.ts";
import { shootOffers } from "./offers-shots.ts";
import { shootPersonas } from "./personas-shots.ts";
import { shootResults } from "./results-shots.ts";
import { shootReview } from "./review-shots.ts";
import { shootSendingDomains } from "./sending-domains-shots.ts";
import { shootSequences } from "./sequences-shots.ts";
import { shootCrm } from "./settings-crm-shots.ts";
import { shootSettingsProviders } from "./settings-providers-shots.ts";
import { startStack } from "./stack.ts";
import { shootTemplates } from "./templates-shots.ts";
import { shootTrackingDomains } from "./tracking-domains-shots.ts";
import { shootUnsubscribe } from "./unsubscribe-shots.ts";

const OUT = fileURLToPath(new URL("../../../docs/screenshots", import.meta.url));
const THEMES = ["light", "dark"] as const;
const WIDTHS = [375, 1280];
const HEIGHT = 900;
const SECTIONS = ["inbox", "companies", "campaigns", "personas", "mailboxes"];
const ERRORS = ["401", "403", "404", "500", "503"];
const WEBHOOK_SECRET = "whsec-screenshots-fake";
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
): Promise<void> {
  mkdirSync(join(OUT, screen), { recursive: true });
  for (const theme of THEMES)
    for (const width of WIDTHS) {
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

async function enterCode(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/setup`);
  await page.getByLabel("Setup code", { exact: true }).fill(await stack.setupCode());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("form", { name: "Connect BuildBase" }).waitFor();
}

async function fillBuildBase(page: Page): Promise<void> {
  const { buildbase } = stack;
  const form = page.getByRole("form", { name: "Connect BuildBase" });
  const field = (name: string) => form.getByRole("textbox", { name });
  await field("BuildBase API address").fill(buildbase.baseUrl);
  await field("Organisation id").fill(buildbase.config.orgId);
  await field("Auth client id").fill(buildbase.config.clientId);
  await form.getByLabel("Auth client secret", { exact: true }).fill(buildbase.config.clientSecret);
  await form.getByLabel("Organisation API token", { exact: true }).fill(buildbase.config.apiToken);
  await form.getByRole("button", { name: "Test and save" }).click();
  await page.getByText("BuildBase is connected.").waitFor();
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

async function signedInShell(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Continue to sign in" }).click();
}
try {
  const fresh = () => browser.newContext();
  // Before setup: the checklist and the setup code, then BuildBase's details.
  await shoot(fresh, "setup", "code", async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await page.getByLabel("Setup code", { exact: true }).waitFor();
    await page.getByText("Done").first().waitFor();
  });
  await shoot(fresh, "setup", "buildbase", enterCode);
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

  // The owner's browser: the code, BuildBase, then sign-in as the first admin.
  const admin = await browser.newContext();
  const owner = await admin.newPage();
  await enterCode(owner);
  await fillBuildBase(owner);
  // Someone signed in without the code is asked for it before becoming admin.
  await shoot(fresh, "setup", "claim", async (page) => {
    await page.goto(`${stack.appOrigin}/inbox`);
    await signedInShell(page);
    await page.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
    await page.goto(`${stack.appOrigin}/setup`);
    await page.getByRole("heading", { name: "Enter the setup code to become the admin" }).waitFor();
  });
  await owner.getByRole("button", { name: "Continue to sign in" }).click();
  await owner.getByRole("button", { name: "Sign in", exact: true }).click();
  await owner.getByText("Setup is complete.").waitFor();
  const webhook = owner.getByRole("form", { name: "Add BuildBase's webhook secret" });
  await webhook.getByLabel("Webhook signing secret", { exact: true }).fill(WEBHOOK_SECRET);
  await webhook.getByRole("button", { name: "Save secret" }).click();
  await owner.getByText("Webhook secret saved.").waitFor();
  await owner.close();
  const asAdmin = () => Promise.resolve(admin);
  await shoot(asAdmin, "setup", "complete", async (page) => {
    await page.goto(`${stack.appOrigin}/setup`);
    await page.getByText("Setup is complete.").waitFor();
  });
  await shoot(fresh, "sign-in", "", async (page) => {
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("heading", { name: "Sign in to Footnote" }).waitFor();
  });
  for (const section of [...SECTIONS, "settings"])
    await shoot(asAdmin, section, "", async (page) => {
      await page.goto(`${stack.appOrigin}/${section}`);
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page
        .getByRole("button", { name: /^Menu$|Switch workspace/ })
        .first()
        .waitFor();
    });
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
  // Connect a mailbox (F-018): the demo's mailbox, then the screen once adapters exist.
  await shootMailboxConnect(stack, (state, open) => shoot(asAdmin, "mailbox-connect", state, open));
  // Sending domains (F-022): the demo's domain failing DMARC, then configured.
  await shootSendingDomains(
    stack,
    () => admin.newPage(),
    (state, open) => shoot(asAdmin, "sending-domains", state, open),
  );
  // Settings: models (F-026): the demo's tasks, spend and keys, then adding a key.
  await shootModels(stack, (state, open) => shoot(asAdmin, "models", state, open));
  // The inbox (F-028, F-030): the demo's replies, a draft to approve, one that needs input.
  await shootInbox(stack, (state, open) => shoot(asAdmin, "inbox", state, open));
  await shootMailboxes(stack, (state, open) => shoot(asAdmin, "mailboxes", state, open));
  await shootSequences(stack, (state, open) => shoot(asAdmin, "sequences", state, open));
  await shootOffers(stack, (screen, state, open) => shoot(asAdmin, screen, state, open));
  await shootPersonas(stack, (state, open) => shoot(asAdmin, "personas", state, open));
  await shootCompanies(stack, (state, open) => shoot(asAdmin, "companies", state, open));
  await shootReview(stack, (state, open) => shoot(asAdmin, "review", state, open));
  await shootCampaigns(stack, (state, open) => shoot(asAdmin, "campaigns", state, open));
  await shootResults(stack, (state, open) => shoot(asAdmin, "results", state, open));
  // Discovery, contact finding, Find companies, template pickers (T-079); tracking domains (T-057); developers (T-061); CRM (T-084).
  const byScreen = (screen: string, state: string, open: (page: Page) => Promise<void>) =>
    shoot(asAdmin, screen, state, open);
  await shootSettingsProviders(stack, () => admin.newPage(), byScreen);
  await shootTemplates(stack, byScreen);
  for (const settings of [shootTrackingDomains, shootDevelopers, shootCrm])
    await settings(stack, () => admin.newPage(), byScreen);
  // The unsubscribe page (F-023): asking first, unsubscribed, and a link that does not work.
  await shootUnsubscribe(stack, (state, open) => shoot(fresh, "unsubscribe", state, open));
  await shoot(asAdmin, "navigation", "menu", async (page) => {
    await page.goto(`${stack.appOrigin}/inbox`);
    await page.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
    const menu = page.getByRole("button", { name: "Menu" });
    if (await menu.isVisible()) {
      await menu.click();
      await page.getByRole("dialog", { name: "Main" }).waitFor();
    } else {
      await page.getByRole("button", { name: /Switch workspace/ }).click();
      await page.getByRole("menu").waitFor();
    }
  });
  process.stdout.write(`${saved.map((path) => `docs/screenshots/${path}`).join("\n")}\n`);
  process.stdout.write(`saved ${String(saved.length)} screenshots\n`);
} finally {
  await browser.close();
  await stack.close();
}
