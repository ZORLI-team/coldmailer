import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { Gallery } from "../src/gallery/index.ts";

const root = join(import.meta.dirname, "..");
const styles = [
  "src/styles/components.css",
  "src/styles/ui.css",
  "src/styles/patterns.css",
  "src/styles/views.css",
]
  .map((file) => readFileSync(join(root, file), "utf8"))
  .join("\n")
  .replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list names `selector`. */
function rulesFor(selector: string): string {
  const pattern = /([^{}]+)\{([^}]*)\}/g;
  return [...styles.matchAll(pattern)]
    .filter(([, selectors]) =>
      (selectors ?? "").split(",").some((part) => part.trim() === selector),
    )
    .map(([, , body]) => body ?? "")
    .join("\n");
}

/** Interactive parts and the selector that draws their keyboard focus. */
const focusRules = [
  ".ce-btn:focus-visible",
  ".ce-input:focus-visible",
  ".ce-select:focus-visible",
  ".ce-textarea:focus-visible",
  ".ce-pill:focus-visible",
  ".ce-nav-item:focus-visible",
  ".ce-ref:focus-visible",
  ".ce-row:focus-visible",
  ".ce-tab:focus-visible",
  ".ce-why summary:focus-visible",
  ".ce-notification:focus-visible",
  ".ce-sort:focus-visible",
  ".ce-link:focus-visible",
  ".ce-action-card:focus-visible",
  "button.ce-wizard-steps__step:focus-visible",
  ".ce-choice-card:has(input:focus-visible)",
  ".ce-segmented input:focus-visible + span",
  ".ce-bulkbar__action:focus-visible",
  ".ce-toast__action:focus-visible",
  ".ce-ui-checkbox:focus-visible",
  ".ce-ui-radio:focus-visible",
  ".ce-ui-switch:focus-visible",
  ".ce-ui-dialog:focus-visible",
  ".ce-board-card:focus-visible",
  ".ce-timeline:focus-visible",
];

describe("accessibility", () => {
  it("AC-F014-4 the gallery in both themes has no axe violations (structure, names, roles)", async () => {
    const { container } = render(<Gallery />);
    const result = await axe.run(container, {
      // jsdom has no layout or paint; colour contrast runs in the browser check (e2e).
      rules: { "color-contrast": { enabled: false } },
    });
    expect(
      result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.html) })),
    ).toEqual([]);
  });

  it.each(focusRules)("AC-F014-4 %s draws a visible 2px focus ring", (selector) => {
    expect(rulesFor(selector)).toMatch(
      /outline:\s*(2px|var\(--focus-width\)) solid var\(--(focus|on-inverse)\)/,
    );
  });

  it("AC-F014-4 the focus-width token is 2px", () => {
    expect(readFileSync(join(root, "src/tokens/tokens.css"), "utf8")).toContain(
      "--focus-width: 2px;",
    );
  });

  it("AC-F014-4 targets are at least 24px with a mouse and 44px on a touch screen (CR-135)", () => {
    const tokens = readFileSync(join(root, "src/tokens/tokens.css"), "utf8");
    expect(tokens).toContain("--target-fine: 24px;");
    expect(tokens).toContain("--target-touch: 44px;");
    expect(rulesFor(".ce-btn")).toContain("min-height: var(--control-md)");
    expect(rulesFor(".ce-nav-item")).toContain("min-height: var(--control-sm)");
    expect(rulesFor(".ce-tab")).toContain("min-height: var(--control-md)");
    expect(rulesFor(".ce-pill::after")).toContain("height: max(100%, var(--target))");
    const ui = readFileSync(join(root, "src/styles/ui.css"), "utf8");
    expect(ui).toMatch(/:root \{\s*--target: var\(--target-fine\);/);
    expect(ui).toMatch(
      /@media \(pointer: coarse\) \{\s*:root \{\s*--target: var\(--target-touch\);\s*\}[^@]*\.ce-btn,[^@]*\.ce-nav-item,[^@]*min-height: var\(--target-touch\);/,
    );
  });
});
