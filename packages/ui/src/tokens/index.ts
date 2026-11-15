/**
 * The design system's tokens for code. The CSS custom properties live in
 * tokens.css (generated from design/system/tokens.json and loaded by
 * `@ce/ui/styles.css`); colour values are here for checks and charts.
 */
export { colorValues, iconSize, iconStroke, tooltipDelay } from "./values.gen.ts";

export const themes = ["light", "dark"] as const;
export type Theme = (typeof themes)[number];

/** Switches every token at once: tokens.css keys the theme on data-theme. */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.dataset["theme"] = theme;
}

/** A token as a CSS value, for the rare style prop that needs one. */
export function tokenVar(name: string): string {
  return `var(--${name})`;
}
