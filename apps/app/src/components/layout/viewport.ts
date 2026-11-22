/**
 * Which of the app's three shapes the window is in (T-090, the approved
 * redesign's responsive rules, CR-114): a phone under 834 px, a tablet from
 * 834 to 1199 px, a desktop from 1200 px. The shell draws different chrome
 * for each; the page itself never changes. The numbers are the breakpoint
 * tokens bp-app-tablet and bp-app-desktop (design/system/tokens.json), as
 * in the media queries of src/styles/shell.css (CR-123).
 */
import { useSyncExternalStore } from "react";

export type Viewport = "phone" | "tablet" | "desktop";

/** Under 834 px. */
export const PHONE_QUERY = "(max-width: 833.98px)";
/** Under 1200 px. */
export const TABLET_QUERY = "(max-width: 1199.98px)";

function matches(query: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

export function currentViewport(): Viewport {
  if (matches(PHONE_QUERY)) return "phone";
  if (matches(TABLET_QUERY)) return "tablet";
  return "desktop";
}

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const lists = [PHONE_QUERY, TABLET_QUERY].map((query) => window.matchMedia(query));
  for (const list of lists) list.addEventListener("change", onChange);
  return () => {
    for (const list of lists) list.removeEventListener("change", onChange);
  };
}

/** The window's shape, updated as it crosses 834 or 1200 px. */
export function useViewport(): Viewport {
  return useSyncExternalStore(subscribe, currentViewport, () => "desktop");
}
