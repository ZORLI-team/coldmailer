import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readTokensJson, renderAll } from "../scripts/styles-source.mjs";
import { applyTheme, colorValues, themes } from "../src/tokens/index.ts";

const root = join(import.meta.dirname, "..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
}

describe("tokens", () => {
  it("AC-F014-1 tokens.css and the copied styles are current with design/system", async () => {
    const files = await renderAll();
    expect(Object.keys(files)).toContain("src/tokens/tokens.css");
    for (const [file, text] of Object.entries(files)) expect(read(file), file).toBe(text);
  });

  it("AC-F014-1 every colour and shadow token has a light and a dark value, keyed on data-theme", () => {
    const json = readTokensJson();
    const css = read("src/tokens/tokens.css");
    const light = block(css, ':root,\n[data-theme="light"]');
    const dark = block(css, '[data-theme="dark"]');
    expect(light).toContain("color-scheme: light;");
    expect(dark).toContain("color-scheme: dark;");
    for (const token of [...json.color.tokens, ...json.shadow.tokens]) {
      if (typeof token.value === "string") {
        expect(light).toContain(`--${token.name}: var(--accent);`);
        continue;
      }
      expect(light).toContain(`--${token.name}: ${token.value["light"] ?? "missing"};`);
      expect(dark).toContain(`--${token.name}: ${token.value["dark"] ?? "missing"};`);
    }
  });

  it("AC-F014-1 spacing, radius, sizing, motion and type come from tokens.json", () => {
    const css = read("src/tokens/tokens.css");
    for (const line of [
      "--space-4: 16px;",
      "--radius-md: 6px;",
      "--control-md: 32px;",
      "--target-touch: 44px;",
      "--duration-base: 200ms;",
      "--z-toast: 60;",
      "--font-letter: Newsreader, Georgia",
    ])
      expect(css).toContain(line);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[^@]*--duration-slow: 0\.01ms;/);
    expect(css).toMatch(/\.letter-body \{\s*font: 400 15px\/24px var\(--font-letter\);/);
  });

  it("AC-F014-1 floating layers stack above dialogs and the drawer, and toasts above them", () => {
    const z = Object.fromEntries(
      readTokensJson().zIndex.tokens.map((token) => [token.name, Number(token.value)]),
    );
    const order = ["z-sticky", "z-dialog", "z-popover", "z-toast"].map((name) => z[name] ?? NaN);
    expect(order.every(Number.isFinite)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(new Set(order).size).toBe(order.length);
    const ui = read("src/styles/ui.css");
    expect(ui).toMatch(/\.ce-ui-popover \{\s*z-index: var\(--z-popover\);/);
    expect(ui).toMatch(/\.ce-ui-overlay \{[^}]*z-index: var\(--z-dialog\);/);
  });

  it("AC-F014-1 the Tailwind entry loads the tokens, then the shadcn mapping and components", () => {
    const entry = read("src/styles/index.css");
    const order = ["tailwindcss", "tokens.css", "fonts.css", "shadcn-theme.css", "components.css"];
    const positions = order.map((part) => entry.indexOf(part));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(read("src/styles/shadcn-theme.css")).toContain("--color-primary: var(--accent);");
  });

  it("AC-F014-1 applyTheme switches the theme on <html>", () => {
    expect(themes).toEqual(["light", "dark"]);
    applyTheme("dark");
    expect(document.documentElement.dataset["theme"]).toBe("dark");
    applyTheme("light");
    expect(document.documentElement.dataset["theme"]).toBe("light");
    expect(colorValues.dark.focus).toBe(colorValues.dark.accent);
  });
});
