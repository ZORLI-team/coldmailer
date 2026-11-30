/**
 * Target sizes for the browser checks (AC-F014-4 as amended by CR-135): at
 * least 44px on a touch screen and 24px (WCAG 2.5.8) with a mouse. Pages
 * narrower than the desktop shape are checked as a touch screen: Chromium's
 * touch emulation makes `(pointer: coarse)` match, so the app draws its
 * touch sizes, and the in-page check picks its minimum from the same query.
 */
import type { Page } from "playwright";

export const TARGETS = { touch: 44, fine: 24 } as const;
const DESKTOP_PX = 1200;

/** Turns on touch emulation for a page narrower than the desktop shape. */
export async function touchBelowDesktop(page: Page, width: number): Promise<void> {
  if (width >= DESKTOP_PX) return;
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
}
