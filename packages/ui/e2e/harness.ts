/**
 * Serves the gallery harness with Vite and drives it in Chromium (the
 * preinstalled Playwright browser). Shared by the e2e checks.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

export interface Harness {
  origin: string;
  browser: Browser;
  close: () => Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const server: ViteDevServer = await createServer({
    configFile: fileURLToPath(new URL("../gallery.vite.config.ts", import.meta.url)),
    server: { port: 0, host: "127.0.0.1" },
    logLevel: "error",
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === "string")
    throw new Error("the gallery server has no port");
  // Text is rasterised the same way on every machine: Chromium on Linux
  // otherwise follows the host's fontconfig hinting, which moves glyph
  // advances, line wraps and so the visual snapshots between machines.
  const browser = await chromium.launch({
    args: ["--font-render-hinting=none", "--disable-lcd-text"],
  });
  return {
    origin: `http://127.0.0.1:${address.port}`,
    browser,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}

export interface Opened {
  page: Page;
  /** Every URL the page requested. */
  requests: string[];
  /** Console errors and page errors. */
  errors: string[];
}

export async function openGallery(
  harness: Harness,
  query: string,
  width: number,
  height = 900,
  touch = false,
): Promise<Opened> {
  const page = await harness.browser.newPage({
    viewport: { width, height },
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
  });
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${harness.origin}/${query}`);
  await page.getByRole("heading", { name: "UI gallery" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  return { page, requests, errors };
}

export interface Violation {
  id: string;
  targets: string[];
}

/**
 * Runs axe-core (every WCAG A and AA rule, colour contrast included) once
 * entrance animations have finished. `skip` names rules a caller checks
 * another way.
 */
export async function axeViolations(page: Page, skip: string[] = []): Promise<Violation[]> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getTiming().iterations === Number.POSITIVE_INFINITY,
      ),
  );
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async (skipped) => {
    const axe = (window as unknown as { axe: typeof import("axe-core") }).axe;
    const result = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: Object.fromEntries(skipped.map((id) => [id, { enabled: false }])),
    });
    return result.violations.map((violation) => ({
      id: violation.id,
      targets: violation.nodes.map((node) => node.target.join(" ")),
    }));
  }, skip);
}
