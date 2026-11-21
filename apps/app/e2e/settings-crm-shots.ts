/**
 * The Settings: CRM screenshots (T-084, F-048, D-024): HubSpot off with no
 * token (`off`); the side sheet that takes the workspace's token (`key`);
 * and HubSpot running on a fake token after an import of its do-not-contact
 * list (`running`). The import is answered in the browser as the API would
 * after asking HubSpot (a fake HubSpot), so HubSpot is never called. Also
 * the helpers the browser checks share.
 */
import type { Page } from "playwright";
import type { Stack } from "./stack.ts";

type ByScreen = (
  screen: string,
  state: string,
  open: (page: Page) => Promise<void>,
) => Promise<void>;
type OpenPage = () => Promise<Page>;

/** A fake private app token: nothing is ever sent to HubSpot. */
export const FAKE_HUBSPOT_TOKEN = "pat-fake-hubspot-screens-8e27";

/** What a fake HubSpot's opportunities and customers add to the do-not-contact list. */
export const IMPORTED = { added: 14, alreadyListed: 2, invalid: 1 };

/** Opens Settings: CRM from the settings page, by its link. */
export async function openCrm(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings`);
  await page.getByRole("link", { name: "Open CRM" }).click();
  await page.getByRole("heading", { level: 1, name: "CRM" }).waitFor();
  await page.getByRole("switch", { name: "Use HubSpot" }).waitFor();
}

/**
 * Answers the do-not-contact import in the browser with `status` and
 * `body`, as the API would after asking a fake HubSpot.
 */
export async function answerImport(
  stack: Stack,
  page: Page,
  status = 200,
  body: unknown = IMPORTED,
): Promise<void> {
  await page.route(`${stack.apiOrigin}/v1/crm/hubspot/do-not-contact/import`, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({
      status,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify(body),
    });
  });
}

/** Turns HubSpot on and saves the workspace's fake token for it. */
export async function turnOnHubSpot(page: Page): Promise<void> {
  const row = page.getByRole("listitem", { name: "HubSpot" });
  const toggle = row.getByRole("switch", { name: "Use HubSpot" });
  if ((await toggle.getAttribute("aria-checked")) !== "true") {
    await toggle.click();
    await page.getByText("HubSpot is on for this workspace.").first().waitFor();
  }
  await row.getByRole("button", { name: "Add a key for HubSpot" }).click();
  const sheet = page.getByRole("dialog", { name: "Add a key for HubSpot" });
  await sheet.getByLabel("API key", { exact: true }).fill(FAKE_HUBSPOT_TOKEN);
  await sheet.getByRole("button", { name: "Save key" }).click();
  await sheet.waitFor({ state: "detached" });
  await row
    .getByText(`On, with this workspace's key ••••${FAKE_HUBSPOT_TOKEN.slice(-4)}.`)
    .waitFor();
}

/** Clicks "Import do-not-contact list" and waits for what it says. */
export async function runImport(page: Page): Promise<void> {
  const section = page.getByRole("region", { name: "Do-not-contact list" });
  await section.getByRole("button", { name: "Import do-not-contact list" }).click();
  await section.getByRole("alert").or(section.getByRole("status")).first().waitFor();
}

/** Saves docs/screenshots/crm/. */
export async function shootCrm(stack: Stack, newPage: OpenPage, byScreen: ByScreen): Promise<void> {
  const crm = (page: Page) => openCrm(stack, page);
  await byScreen("crm", "off", crm);
  await byScreen("crm", "key", async (page) => {
    await crm(page);
    await page.getByRole("button", { name: "Add a key for HubSpot" }).click();
    await page.getByRole("dialog", { name: "Add a key for HubSpot" }).waitFor();
  });
  const setup = await newPage();
  await crm(setup);
  await turnOnHubSpot(setup);
  await setup.close();
  await byScreen("crm", "running", async (page) => {
    await answerImport(stack, page);
    await crm(page);
    await page.getByText("Running", { exact: true }).waitFor();
    await runImport(page);
  });
}
