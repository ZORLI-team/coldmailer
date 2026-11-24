/**
 * Themes BuildBase's pre-built screens from the design system's tokens, as
 * design/system/README.md asks (Governance). The SDK reads shadcn-style HSL
 * triplets on `.saas-os-ui` and switches on a `dark` class, so this writes
 * both themes' triplets, converted from @ce/ui's token values, keyed on our
 * `data-theme` (docs: @buildbase/sdk docs/THEMING.md).
 */
import { colorValues, type Theme } from "@ce/ui/tokens";

type Token = keyof (typeof colorValues)["light"];

/** Each SDK variable and the design token it takes. */
export const SDK_TOKEN_MAP: Readonly<Record<string, Token>> = {
  "--background": "surface-panel",
  "--foreground": "ink",
  "--card": "surface-panel",
  "--card-foreground": "ink",
  "--popover": "surface-panel",
  "--popover-foreground": "ink",
  "--primary": "accent",
  "--primary-foreground": "on-accent",
  "--secondary": "surface-muted",
  "--secondary-foreground": "ink",
  "--muted": "surface-muted",
  "--muted-foreground": "ink-secondary",
  "--accent": "surface-muted",
  "--accent-foreground": "ink",
  "--destructive": "critical",
  "--destructive-foreground": "surface-panel",
  "--destructive-text": "critical",
  "--success": "positive",
  "--success-foreground": "surface-panel",
  "--success-text": "positive",
  "--warning": "waiting",
  "--warning-foreground": "surface-panel",
  "--warning-text": "waiting",
  "--info": "accent",
  "--info-foreground": "on-accent",
  "--info-text": "accent-ink",
  "--border": "line",
  "--input": "control-border",
  "--ring": "focus",
};

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const BYTE_RANGE = 255;
const DEGREES = 360;
const SECTOR_DEGREES = 60;
const SECTORS = 6;
const PERCENT = 100;

/** A token's 6-digit hex colour as an HSL triplet (`224 70% 46%`); null for anything else. */
export function hexToHslTriplet(hex: string): string | null {
  const match = HEX.exec(hex);
  if (match === null) return null;
  const [r, g, b] = match.slice(1).map((part) => Number.parseInt(part, 16) / BYTE_RANGE) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  let hue = 0;
  let saturation = 0;
  if (delta !== 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === r) hue = ((g - b) / delta) % SECTORS;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue = (hue * SECTOR_DEGREES + DEGREES) % DEGREES;
  }
  return `${Math.round(hue)} ${Math.round(saturation * PERCENT)}% ${Math.round(lightness * PERCENT)}%`;
}

function declarations(theme: Theme): string {
  return Object.entries(SDK_TOKEN_MAP)
    .map(([variable, token]) => {
      const triplet = hexToHslTriplet(colorValues[theme][token]);
      return triplet === null ? "" : `${variable}: ${triplet};`;
    })
    .join(" ");
}

/** The stylesheet: light on `.saas-os-ui`, dark under `data-theme="dark"`. */
export function buildBaseThemeCss(): string {
  return [
    `.saas-os-ui { ${declarations("light")} }`,
    `[data-theme="dark"] .saas-os-ui, .saas-os-ui[data-theme="dark"] { ${declarations("dark")} }`,
  ].join("\n");
}

const STYLE_ID = "ce-buildbase-theme";

/** Adds the stylesheet once, after the SDK's own, so it wins. */
export function installBuildBaseTheme(doc: Document = document): void {
  if (doc.getElementById(STYLE_ID) !== null) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = buildBaseThemeCss();
  doc.head.append(style);
}
