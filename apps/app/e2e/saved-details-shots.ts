/**
 * The saved-detail screenshots (CR-261), with the demo seeded and three
 * attributes defined: a file whose columns fill them, with a value that does
 * not fit, and the companies kept to a number's range. The attributes and
 * the values are made over the API first.
 */
import type { BrowserContext, Page } from "playwright";
import { openImport } from "./companies-shots.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";
import { apiCaller, type Call } from "./tasks-shots.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

const CHANNELS = [
  "Company,Website,Name,Title,Follower count,Tier,Best channel",
  "Loud Ledger,loudledger.example,Ana Costa,Host,1.2M,gold,Podcast",
  'Calm Books,calmbooks.example,Ben Ito,Editor,"9,500",silver,Newsletter',
  "Vague Numbers,vaguenumbers.example,Cat Moss,Host,lots,gold,",
].join("\n");

async function seedDetails(call: Call): Promise<void> {
  const define = (key: string, title: string, appliesTo: string, valueType: string) =>
    call("POST", "/v1/attributes", {
      ...{ key, title, appliesTo, valueType },
      description: "Use it to choose whom to write to first. Never name the number.",
      ...(valueType === "choice" ? { choices: ["Gold", "Silver"] } : {}),
    });
  await define("follower_count", "Followers", "company", "number");
  await define("tier", "Tier", "company", "choice");
  await define("best_channel", "Best channel", "contact", "text");
  await call("POST", "/v1/imports", { source: "csv", csv: CHANNELS });
}

/** Saves the import and the filter of docs/screenshots/companies/. */
export async function shootSavedDetails(
  stack: Stack,
  context: BrowserContext,
  shoot: Shoot,
): Promise<void> {
  seedDemoDatabase(stack);
  await seedDetails(await apiCaller(stack, context));
  await shoot("import-details", async (page) => {
    await openImport(stack, page);
    await page.locator('input[type="file"]').setInputFiles({
      name: "channels.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(CHANNELS.replaceAll(".example", "-two.example")),
    });
    await page.getByRole("combobox", { name: "Followers (company)" }).waitFor();
  });
  await shoot("saved-detail", async (page) => {
    await page.goto(`${stack.appOrigin}/companies`);
    await page.getByRole("combobox", { name: "Saved detail" }).click();
    await page.getByRole("option", { name: "Followers" }).click();
    const least = page.getByLabel("At least", { exact: true });
    await least.fill("10000");
    await least.press("Enter");
    await page.getByRole("row").filter({ hasText: "Calm Books" }).waitFor({ state: "detached" });
    await page.getByRole("row").filter({ hasText: "Loud Ledger" }).waitFor();
  });
}
