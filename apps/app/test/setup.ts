import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Under a full parallel `pnpm verify` the machine is busy and the default 1 s
// wait for async UI is too short; waiting longer changes no assertion.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** jsdom has no ResizeObserver, matchMedia or scrollIntoView; Radix, cmdk and the theme call them. */
class NoResizeObserver {
  observe(): void {
    return undefined;
  }
  unobserve(): void {
    return undefined;
  }
  disconnect(): void {
    return undefined;
  }
}
globalThis.ResizeObserver = NoResizeObserver;
Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });
Object.defineProperty(window, "scrollTo", { value: () => undefined });
// Writable, so a test can stand in a phone or tablet width (test/shell.test.tsx).
Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }),
});
