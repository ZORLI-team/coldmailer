/**
 * The guided setup's screenshots (CR-151, D-024), light and dark at 375, 834
 * and 1280 px, to docs/screenshots/start/: the address form, the drafts to
 * check, and a step's screen under the setup bar. `pnpm screenshots` saves
 * them with every screen, before the demo is seeded: only a workspace with
 * nothing in it starts here. The drafts are answered in the browser.
 */
import { HOME_WIDTHS, openHome } from "./home-flow.ts";
import type { ShootAt } from "./shell-shots.ts";
import type { Stack } from "./stack.ts";
import { answerDrafts, draftFromWebsite, openStart } from "./start-flow.ts";

export async function shootStart(stack: Stack, shootAt: ShootAt): Promise<void> {
  await shootAt("address", HOME_WIDTHS, (page) => openStart(stack, page));
  await shootAt("drafts", HOME_WIDTHS, async (page) => {
    await answerDrafts(stack, page);
    await openStart(stack, page);
    await draftFromWebsite(page);
  });
  await shootAt("step", HOME_WIDTHS, async (page) => {
    await openHome(stack, page);
    await page
      .getByRole("region", { name: "Next step · 1 of 8" })
      .getByRole("link", { name: "Connect a mailbox" })
      .click();
    await page.getByRole("region", { name: "Setup steps" }).waitFor();
  });
}
