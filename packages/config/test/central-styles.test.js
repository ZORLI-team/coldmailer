// @ts-check
/**
 * Styles, loaders and spinners come from one place (CR-136). The app's
 * stylesheets all live in apps/app/src/styles (each screen's own in
 * styles/screens, still loaded with its screen, CR-123); @ce/ui's in its
 * styles, tokens and gallery folders. Loading and busy states are drawn by
 * @ce/ui (Skeleton shapes, LoadingScreen, Spinner, Button's busy prop), so the
 * app defines no skeleton, spinner or loading-screen styles of its own.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./helpers.js";

const APP_SOURCE = "apps/app/src";
const APP_STYLES = "apps/app/src/styles/";
const UI_STYLE_FOLDERS = [
  "packages/ui/src/styles/",
  "packages/ui/src/tokens/",
  "packages/ui/src/gallery/",
];

/**
 * @param {string} dir Repository-relative folder.
 * @param {RegExp} name Files to keep.
 * @returns {string[]} Repository-relative files under it.
 */
function filesUnder(dir, name) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} abs */
  const walk = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const path = join(abs, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== "dist") walk(path);
      } else if (name.test(entry.name)) {
        files.push(relative(repoRoot, path));
      }
    }
  };
  walk(join(repoRoot, dir));
  return files;
}

/**
 * The repository-relative files a source file imports CSS from.
 * @param {string} file Repository-relative source file.
 * @param {string} text Its contents.
 * @returns {string[]}
 */
export function cssImports(file, text) {
  const found = [...text.matchAll(/(?:import|from)\s*["']([^"']+\.css)["']/g)];
  return found.map((match) => {
    const spec = match[1] ?? "";
    return spec.startsWith(".") ? normalize(join(dirname(file), spec)) : spec;
  });
}

/**
 * Loading and busy styles the app must take from @ce/ui instead.
 * @param {string} text A stylesheet or a source file.
 * @returns {string[]} The offending selectors or class names.
 */
export function ownLoadingStyles(text) {
  const pattern =
    /\.?ce-app-(skeleton|spinner|loading)[\w-]*|\bce-app-center__card\b|@keyframes\s+[\w-]*(spin|pulse)[\w-]*/g;
  return [...text.matchAll(pattern)].map((match) => match[0]);
}

describe("CR-136 styles come from a central place", () => {
  it("CR-136 every stylesheet of the app is in apps/app/src/styles", () => {
    const outside = filesUnder(APP_SOURCE, /\.css$/).filter((file) => !file.startsWith(APP_STYLES));
    expect(outside).toEqual([]);
  });

  it("CR-136 every stylesheet of @ce/ui is in its styles, tokens or gallery folder", () => {
    const outside = filesUnder("packages/ui/src", /\.css$/).filter(
      (file) => !UI_STYLE_FOLDERS.some((folder) => file.startsWith(folder)),
    );
    expect(outside).toEqual([]);
  });

  it("CR-136 the app imports CSS only from its styles folder or @ce/ui", () => {
    /** @type {string[]} */
    const wrong = [];
    for (const file of filesUnder(APP_SOURCE, /\.(ts|tsx)$/)) {
      for (const target of cssImports(file, readFileSync(join(repoRoot, file), "utf8"))) {
        if (!target.startsWith(APP_STYLES) && !target.startsWith("@ce/ui/")) {
          wrong.push(`${file} imports ${target}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("CR-136 the app draws no skeleton, spinner or loading screen of its own", () => {
    /** @type {string[]} */
    const found = [];
    for (const file of filesUnder(APP_SOURCE, /\.(css|ts|tsx)$/)) {
      for (const hit of ownLoadingStyles(readFileSync(join(repoRoot, file), "utf8"))) {
        found.push(`${file}: ${hit}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("CR-136 finds CSS imports and the app's own loading styles", () => {
    expect(cssImports("apps/app/src/routes/inbox/x.tsx", 'import "./inbox.css";')).toEqual([
      "apps/app/src/routes/inbox/inbox.css",
    ]);
    expect(
      cssImports("apps/app/src/routes/inbox/x.tsx", 'import "../../styles/screens/inbox.css";'),
    ).toEqual(["apps/app/src/styles/screens/inbox.css"]);
    expect(cssImports("apps/app/src/main.tsx", 'import "@ce/ui/styles.css";')).toEqual([
      "@ce/ui/styles.css",
    ]);
    expect(ownLoadingStyles(".ce-app-skeleton--row { height: 1px; }")).toEqual([
      ".ce-app-skeleton--row",
    ]);
    expect(ownLoadingStyles("@keyframes ce-inbox-spin { to { rotate: 1turn; } }")).toEqual([
      "@keyframes ce-inbox-spin",
    ]);
    expect(ownLoadingStyles('<Skeleton shape="row" />')).toEqual([]);
    expect(ownLoadingStyles("@keyframes ce-app-slide-up {}")).toEqual([]);
  });
});
