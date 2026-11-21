/**
 * The unsubscribe page screenshots (F-023, D-024): the page the API serves
 * at a cold email's `/u/{token}` link, asking before it changes anything;
 * after its button is pressed; and for a link that is not ours. The page
 * follows the reader's system theme, so each shot sets the colour scheme
 * the screenshot run picked. Links are signed with the stack's fake
 * MASTER_KEY; no mail is sent.
 */
import type { Page } from "playwright";
import type { Stack } from "./stack.ts";
import { unsubscribeLink } from "./unsubscribe-link.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

const WORKSPACE = "ws_01JE2E0VNSVBSCR1BE00000000";
const MESSAGE = "msg_01JE2E0VNSVBSCR1BE00000000";

/** Opens `url` in the theme the screenshot run stored for this page. */
async function openThemed(page: Page, url: string): Promise<void> {
  await page.goto(url);
  const theme = await page.evaluate(() => window.localStorage.getItem("ce-theme"));
  await page.emulateMedia({ colorScheme: theme === "dark" ? "dark" : "light" });
  await page.getByRole("heading", { level: 1 }).waitFor();
}

export async function shootUnsubscribe(stack: Stack, shoot: Shoot): Promise<void> {
  let sent = 0;
  const nextLink = () => {
    sent += 1;
    return unsubscribeLink(stack, WORKSPACE, `reader.${String(sent)}@northwind.example`, MESSAGE);
  };
  await shoot("", async (page) => {
    await openThemed(page, await nextLink());
  });
  await shoot("unsubscribed", async (page) => {
    await openThemed(page, await nextLink());
    await page.getByRole("button", { name: "Unsubscribe" }).click();
    await page.getByRole("heading", { level: 1, name: "You are unsubscribed" }).waitFor();
  });
  await shoot("invalid", async (page) => {
    await openThemed(page, `${stack.apiOrigin}/u/not-a-token`);
  });
}
