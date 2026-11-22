/**
 * `pnpm --filter @ce/site screenshots`: builds the site and saves each page,
 * light and dark at 375 and 1280 px, to docs/screenshots/site/ (decision
 * D-024). Pages are full length except the long guide (its first screen);
 * Chromium, PNG at device scale 1.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { showAllImages } from "./browser.ts";
import { SITE_PAGES } from "./pages.ts";
import { serveSite } from "./static-server.ts";

const OUT =
  process.env.SITE_SHOTS_DIR ??
  fileURLToPath(new URL("../../../docs/screenshots/site", import.meta.url));
const THEMES = ["light", "dark"] as const;
const WIDTHS = [375, 1280];
const HEIGHT = 900;

mkdirSync(OUT, { recursive: true });
const site = await serveSite();
const browser = await chromium.launch();
const saved: string[] = [];
try {
  for (const { name, path, fullPage } of SITE_PAGES) {
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        const page = await browser.newPage({
          viewport: { width, height: HEIGHT },
          colorScheme: theme,
        });
        await page.goto(`${site.origin}${path}`, { waitUntil: "networkidle" });
        await showAllImages(page);
        const file = join(OUT, `${name}-${width}-${theme}.png`);
        await page.screenshot({ path: file, fullPage });
        saved.push(file);
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
  await site.close();
}
process.stdout.write(`${saved.length} screenshots in ${OUT}\n`);
