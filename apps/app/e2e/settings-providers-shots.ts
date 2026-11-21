/**
 * The outside-provider screenshots (T-079, D-024), with the demo seeded:
 * Settings: discovery and Settings: contact finding with every provider off,
 * adding a key in the side sheet, then with Exa and Hunter running on the
 * workspace's own (fake) keys and ZeroBounce turned on but still without a
 * key; and "Find companies" on the import screen with Exa's suggestions,
 * one of them already in the workspace. The suggestions are answered in the
 * browser, so no discovery provider is ever called. Also the helpers the
 * browser checks share.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (screen: string, state: string, open: (page: Page) => Promise<void>) => Promise<void>;

/** Fake keys only: nothing is ever sent to the providers. */
export const FAKE_KEYS = {
  exa: "fake-exa-key-screens-7c41",
  hunter: "fake-hunter-key-screens-2d9e",
  zerobounce: "fake-zerobounce-key-screens-5b0a",
} as const;

/** What Exa would suggest for "UK agencies on retainers", on reserved `.example` domains. */
export const SUGGESTIONS = [
  {
    name: "Paperplane Agency",
    domain: "paperplane.example",
    url: "https://paperplane.example",
    inWorkspace: false,
  },
  {
    name: "Copperleaf Digital",
    domain: "copperleafdigital.example",
    url: "https://copperleafdigital.example",
    inWorkspace: true,
  },
  {
    name: "Orbital PR",
    domain: "orbitalpr.example",
    url: "https://orbitalpr.example/about",
    inWorkspace: false,
  },
];

/** Opens a settings screen from the settings page, by its link. */
export async function openSettings(
  stack: Stack,
  page: Page,
  link: string,
  heading: string,
): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings`);
  await page.getByRole("link", { name: link }).click();
  await page.getByRole("heading", { level: 1, name: heading }).waitFor();
  await page.getByRole("switch").first().waitFor();
}

/** Turns a provider on and, with `key`, saves the workspace's key for it. */
export async function turnOnProvider(page: Page, name: string, key?: string): Promise<void> {
  const row = page.getByRole("listitem", { name });
  const toggle = row.getByRole("switch", { name: `Use ${name}` });
  if ((await toggle.getAttribute("aria-checked")) !== "true") {
    await toggle.click();
    await page.getByText(`${name} is on for this workspace.`).first().waitFor();
  }
  if (key === undefined) return;
  await row.getByRole("button", { name: `Add a key for ${name}` }).click();
  const sheet = page.getByRole("dialog", { name: `Add a key for ${name}` });
  await sheet.getByLabel("API key", { exact: true }).fill(key);
  await sheet.getByRole("button", { name: "Save key" }).click();
  await sheet.waitFor({ state: "detached" });
  await row.getByText(`On, with this workspace's key ••••${key.slice(-4)}.`).waitFor();
}

/** Answers Exa's search in the browser, as the API would after asking Exa. */
export async function answerSearch(stack: Stack, page: Page): Promise<void> {
  await page.route(`${stack.apiOrigin}/v1/discovery/exa/search`, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify({ items: SUGGESTIONS }),
    });
  });
}

/** Saves docs/screenshots/discovery/, contact-finding/ and companies/import-find-*. */
export async function shootSettingsProviders(
  stack: Stack,
  newPage: () => Promise<Page>,
  shoot: Shoot,
): Promise<void> {
  seedDemoDatabase(stack);
  const discovery = (page: Page) => openSettings(stack, page, "Open discovery", "Discovery");
  const contactFinding = (page: Page) =>
    openSettings(stack, page, "Open contact finding", "Contact finding");
  await shoot("discovery", "off", discovery);
  await shoot("discovery", "key", async (page) => {
    await discovery(page);
    await page.getByRole("button", { name: "Add a key for Exa" }).click();
    await page.getByRole("dialog", { name: "Add a key for Exa" }).waitFor();
  });
  await shoot("contact-finding", "off", contactFinding);

  const setup = await newPage();
  await discovery(setup);
  await turnOnProvider(setup, "Exa", FAKE_KEYS.exa);
  await contactFinding(setup);
  await turnOnProvider(setup, "Hunter", FAKE_KEYS.hunter);
  await turnOnProvider(setup, "ZeroBounce");
  await setup.close();

  await shoot("discovery", "", async (page) => {
    await discovery(page);
    await page.getByText("Running").waitFor();
  });
  await shoot("contact-finding", "", async (page) => {
    await contactFinding(page);
    await page.getByText("Needs a key").waitFor();
  });
  await shoot("companies", "import-find", async (page) => {
    await answerSearch(stack, page);
    await page.goto(`${stack.appOrigin}/companies/import`);
    const panel = page.getByRole("region", { name: "Find companies" });
    await panel.getByLabel("Companies like", { exact: true }).fill("UK agencies on retainers");
    await panel.getByRole("button", { name: "Search Exa" }).click();
    await panel.getByText("Already in this workspace").waitFor();
  });
}
