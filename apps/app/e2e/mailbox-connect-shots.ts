/**
 * The Connect a mailbox screenshots (F-018, D-024): the screen as the server
 * is today (no mail adapter installed) with the demo's mailbox seeded; the
 * same screen as it will look once the adapters land (T-025, T-026, T-056),
 * from the API's own answer with every kind marked available; and the SMTP
 * and IMAP form open.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

async function withMailAdapters(stack: Stack, page: Page): Promise<void> {
  await page.route(`${stack.apiOrigin}/v1/mailboxes/connect-options`, async (route) => {
    const response = await route.fetch();
    const options = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      json: { ...options, available: { google: true, microsoft: true, smtp: true } },
    });
  });
}

export async function shootMailboxConnect(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  const connect = `${stack.appOrigin}/mailboxes/connect`;
  const connected = (page: Page) =>
    page
      .getByRole("region", { name: "Connected mailboxes" })
      .getByText("founder@example.com")
      .waitFor();
  await shoot("", async (page) => {
    await page.goto(connect);
    await connected(page);
  });
  await shoot("adapters", async (page) => {
    await withMailAdapters(stack, page);
    await page.goto(connect);
    await connected(page);
    await page.getByRole("button", { name: "Connect with Google" }).waitFor();
  });
  await shoot("smtp", async (page) => {
    await withMailAdapters(stack, page);
    await page.goto(connect);
    await connected(page);
    await page.getByRole("button", { name: "Connect with SMTP and IMAP" }).click();
    await page.getByRole("form", { name: "Connect with SMTP and IMAP" }).waitFor();
  });
}
