/** Home's jsdom helpers (T-092): widths, axe, the clipboard and opening Home. */
import { screen } from "@testing-library/react";
import axe from "axe-core";
import { vi } from "vitest";
import { PHONE_QUERY, TABLET_QUERY } from "../../src/components/layout/viewport.ts";
import { renderAppAt } from "./render-app.tsx";
import { resetSdk, setSdk, WORKSPACES } from "./sdk.ts";

export * from "./home.ts";

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

const standIn = window.matchMedia.bind(window);

/** Stands in a window `width` px wide for the shell's media queries. */
export function useWidth(width: number): void {
  const limits: Record<string, number> = { [PHONE_QUERY]: 834, [TABLET_QUERY]: 1200 };
  window.matchMedia = (query: string) =>
    ({
      matches: width < (limits[query] ?? 0),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
}

export const resetHome = {
  before: () => {
    resetSdk();
    setSdk({ currentWorkspace: WORKSPACES[0] ?? null });
    window.localStorage.clear();
  },
  after: () => {
    window.matchMedia = standIn;
  },
};

export async function violations(root: Element = document.body): Promise<string[]> {
  const result = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

export function copySpy() {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

export const TITLE = "Get ready to send your first campaign";

export async function openHome(): Promise<HTMLElement> {
  renderAppAt("/");
  await screen.findByRole("heading", { level: 1, name: TITLE });
  return await screen.findByRole("region", { name: "Setup" });
}
