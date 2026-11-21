/**
 * The Settings: models screenshots (F-026, D-024), with the demo seeded:
 * the demo workspace's tasks (drafting on Workers AI's large model), this
 * month's calls and spend at 61% of its cap, its rules for members and the
 * provider keys, with the instance's AI Gateway as an instance admin sees
 * it; then adding a provider key in its side sheet. No model is called.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

export async function shootModels(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  const opened = async (page: Page) => {
    await page.goto(`${stack.appOrigin}/settings/models`);
    await page.getByRole("row").filter({ hasText: "Triage" }).getByText("412 calls").waitFor();
    await page.getByRole("form", { name: "AI Gateway" }).waitFor();
  };
  await shoot("", opened);
  await shoot("key", async (page) => {
    await opened(page);
    await page.getByRole("button", { name: "Add a key for Anthropic" }).click();
    await page.getByRole("dialog", { name: "Add a key for Anthropic" }).waitFor();
  });
}
