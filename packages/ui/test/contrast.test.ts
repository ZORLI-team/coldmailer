import { describe, expect, it } from "vitest";
import { colorValues, themes } from "../src/tokens/index.ts";
import { contrast } from "./contrast.ts";

type Color = keyof (typeof colorValues)["light"];

/** Text on the grounds the design system puts it on (tokens.json usage). */
const textPairs: [Color, Color][] = [
  ...(["ink", "ink-secondary", "ink-tertiary"] as const).flatMap((ink) =>
    (["surface-page", "surface-panel"] as const).map((ground): [Color, Color] => [ink, ground]),
  ),
  ["ink", "surface-sunken"],
  ["ink", "surface-muted"],
  ["ink-secondary", "surface-sunken"],
  ["ink-secondary", "surface-muted"],
  ["accent", "surface-panel"],
  ["accent", "surface-page"],
  ["on-accent", "accent"],
  ["on-accent", "accent-hover"],
  ["accent-ink", "accent-tint"],
  ["ink", "accent-tint"],
  ["ink", "marker"],
  ["on-inverse", "inverse"],
  ["ink", "caution-tint"],
  ...(["positive", "waiting", "caution", "critical"] as const).flatMap((status) => [
    [status, "surface-panel"] as [Color, Color],
    [status, `${status}-tint`] as [Color, Color],
  ]),
];

/**
 * Control edges, the focus ring and chart marks need 3:1 (non-text contrast).
 * control-border promises 3:1 on every surface (tokens.json, CR-029), so a
 * control may sit on the page ground, a sunken side panel or a muted box.
 */
const edgePairs: [Color, Color][] = [
  ["control-border", "surface-panel"],
  ["control-border", "surface-page"],
  ["control-border", "surface-sunken"],
  ["control-border", "surface-muted"],
  ["focus", "surface-panel"],
  ["focus", "surface-page"],
  ["accent", "surface-panel"],
  ["viz-strong", "surface-panel"],
  ["viz-medium", "surface-panel"],
  ["viz-muted", "surface-panel"],
  ["viz-positive", "surface-panel"],
  ["viz-waiting", "surface-panel"],
  ["viz-caution", "surface-panel"],
  ["viz-critical", "surface-panel"],
];

describe("contrast", () => {
  it.each(themes)("AC-F014-4 every text pair meets 4.5:1 in the %s theme", (theme) => {
    const values = colorValues[theme];
    const failing = textPairs
      .map(([text, ground]) => ({ text, ground, ratio: contrast(values[text], values[ground]) }))
      .filter(({ ratio }) => ratio < 4.5);
    expect(failing).toEqual([]);
  });

  it.each(themes)(
    "AC-F014-4 every control edge and chart mark meets 3:1 in the %s theme",
    (theme) => {
      const values = colorValues[theme];
      const failing = edgePairs
        .map(([edge, ground]) => ({ edge, ground, ratio: contrast(values[edge], values[ground]) }))
        .filter(({ ratio }) => ratio < 3);
      expect(failing).toEqual([]);
    },
  );

  it("computes WCAG contrast", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrast("#ffffff", "#ffffff")).toBe(1);
  });
});
