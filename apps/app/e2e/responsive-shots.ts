/**
 * The inbox, review and campaigns screenshots in the redesign's three shapes
 * (T-094, CR-114, D-024): light and dark at 375, 834 and 1280 px, to
 * docs/screenshots/inbox/, review/ and campaigns/. `pnpm screenshots` saves
 * them with every screen; `node e2e/responsive-shots.ts` (from apps/app)
 * saves only these (with the inbox's save-answer state, which
 * e2e/offers-shots.ts opens), on a stack of its own, with the demo seeded.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { shootCampaigns } from "./campaigns-shots.ts";
import { shootInbox } from "./inbox-shots.ts";
import { shootOffers } from "./offers-shots.ts";
import { shootReview } from "./review-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack } from "./stack.ts";

export const RESPONSIVE_WIDTHS = [375, 834, 1280] as const;
const THEMES = ["light", "dark"] as const;
const HEIGHT = 900;
const OUT = fileURLToPath(new URL("../../../docs/screenshots", import.meta.url));

/** Run on its own: a fresh stack, setup, then only these three screens' screenshots. */
async function main(): Promise<void> {
  const stack = await startStack();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const setup = await context.newPage();
    await finishSetup(stack, setup);
    await setup.close();
    const saved: string[] = [];
    const shootTo =
      (folder: string) =>
      async (
        state: string,
        open: (page: Page) => Promise<void>,
        widths: readonly number[] = RESPONSIVE_WIDTHS,
      ) => {
        mkdirSync(join(OUT, folder), { recursive: true });
        for (const theme of THEMES)
          for (const width of widths) {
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
            await page.screenshot({ path: join(OUT, folder, name), fullPage: true });
            saved.push(`docs/screenshots/${folder}/${name}`);
            await page.close();
          }
      };
    await shootInbox(stack, shootTo("inbox"));
    // The composer's save-answer state (AC-F033-3) is shot with the offers; only its inbox shot here.
    await shootOffers(stack, (screen, state, open) =>
      screen === "inbox" ? shootTo("inbox")(state, open) : Promise.resolve(),
    );
    await shootReview(stack, shootTo("review"));
    await shootCampaigns(stack, shootTo("campaigns"));
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
