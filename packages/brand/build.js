// @ts-check
/**
 * Build helpers that hand the brand to the app (Vite) and the site (Astro)
 * (CR-120): one logo file, assets/icon.svg, served at /favicon.svg in
 * development and written into each build, and `%BRAND_NAME%` in an HTML
 * entry replaced by the brand's name. No app keeps its own copy.
 */
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND, brandProblems } from "./src/index.ts";

/** Where the logo is served and written. */
export const FAVICON_PATH = "/favicon.svg";

const ICON_FILE = fileURLToPath(new URL("./assets/icon.svg", import.meta.url));

/** Stops a build whose brand config has a mistake, naming each one. */
export function checkBrand() {
  const problems = brandProblems(BRAND);
  if (problems.length > 0) throw new Error(`packages/brand/src/config.ts: ${problems.join("; ")}`);
}

/** The logo's markup, read once per build. */
export function iconSvg() {
  return readFileSync(ICON_FILE, "utf8");
}

/** @param {string} text */
function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * @typedef {{ setHeader(name: string, value: string): void, end(body: string): void }} Response
 * @typedef {{ middlewares: { use(path: string, handler: (req: unknown, res: Response) => void): void } }} DevServer
 */

/** @param {DevServer} server */
function serveIcon(server) {
  server.middlewares.use(FAVICON_PATH, (_request, response) => {
    response.setHeader("Content-Type", "image/svg+xml");
    response.end(iconSvg());
  });
}

/** A Vite plugin for the app: the favicon, and the brand's name in index.html. */
export function brandVite() {
  checkBrand();
  return {
    name: "ce-brand",
    /** @param {DevServer} server */
    configureServer(server) {
      serveIcon(server);
    },
    transformIndexHtml: {
      order: /** @type {const} */ ("pre"),
      /** @param {string} html */
      handler(html) {
        return html.replaceAll("%BRAND_NAME%", escapeHtml(BRAND.name));
      },
    },
    /** @this {{ emitFile(file: { type: "asset", fileName: string, source: string }): string }} */
    generateBundle() {
      this.emitFile({ type: "asset", fileName: FAVICON_PATH.slice(1), source: iconSvg() });
    },
  };
}

/** An Astro integration for the site: the favicon in development and in the build. */
export function brandAstro() {
  checkBrand();
  return {
    name: "ce-brand",
    hooks: {
      /** @param {{ server: DevServer }} options */
      "astro:server:setup": ({ server }) => {
        serveIcon(server);
      },
      /** @param {{ dir: URL }} options */
      "astro:build:done": async ({ dir }) => {
        const out = fileURLToPath(dir);
        await mkdir(out, { recursive: true });
        await writeFile(join(out, FAVICON_PATH.slice(1)), iconSvg());
      },
    },
  };
}
