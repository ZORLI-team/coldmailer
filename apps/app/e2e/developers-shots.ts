/**
 * The Settings: developers screenshots (F-048, D-024): with nothing yet
 * (`empty`); then an endpoint (a fake receiver on localhost) with a test
 * delivery in its log and an API key, as the screen shows them (``). No
 * real host is reached.
 */
import type { Page } from "playwright";
import type { Stack } from "./stack.ts";
import { startWebhookReceiver } from "./webhook-receiver.ts";

type ByScreen = (
  screen: string,
  state: string,
  open: (page: Page) => Promise<void>,
) => Promise<void>;
type OpenPage = () => Promise<Page>;

export async function shootDevelopers(
  stack: Stack,
  newPage: OpenPage,
  byScreen: ByScreen,
): Promise<void> {
  const receiver = await startWebhookReceiver();
  try {
    const screen = `${stack.appOrigin}/settings/developers`;
    const opened = (ready: (page: Page) => Promise<void>) => async (page: Page) => {
      await page.goto(screen);
      await page.getByRole("heading", { level: 1, name: "Developers" }).waitFor();
      await ready(page);
    };
    await byScreen(
      "developers",
      "empty",
      opened((page) => page.getByText("No API keys yet").waitFor()),
    );

    const page = await newPage();
    await opened(() => Promise.resolve())(page);
    const form = page.getByRole("form", { name: "Add an endpoint" });
    await form.getByLabel("Endpoint address", { exact: true }).fill(receiver.url);
    await form.locator("label").filter({ hasText: "triage.completed" }).click();
    await form.locator("label").filter({ hasText: "message.sent" }).click();
    await form.getByRole("button", { name: "Add endpoint" }).click();
    await page.getByRole("button", { name: "I have saved it" }).click();
    await page.getByRole("button", { name: `Actions for ${receiver.url}` }).click();
    await page.getByRole("menuitem", { name: "Send a test event" }).click();
    await page.getByText("Delivered", { exact: true }).waitFor();
    const keys = page.getByRole("form", { name: "Make an API key" });
    await keys.getByLabel("Name", { exact: true }).fill("CRM sync");
    await keys.getByRole("combobox", { name: "Role" }).click();
    await page.getByRole("option", { name: "member", exact: true }).click();
    await keys.getByRole("button", { name: "Make key" }).click();
    await page.getByRole("button", { name: "I have saved it" }).click();
    await page.close();
    await byScreen(
      "developers",
      "",
      opened(async (shot) => {
        await shot.getByRole("row").filter({ hasText: "CRM sync" }).waitFor();
        await shot.getByRole("button", { name: `Actions for ${receiver.url}` }).click();
        await shot.getByRole("menuitem", { name: "Show deliveries" }).click();
        await shot.getByText("Delivered", { exact: true }).waitFor();
      }),
    );
  } finally {
    await receiver.close();
  }
}
