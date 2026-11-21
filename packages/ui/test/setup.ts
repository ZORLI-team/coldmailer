import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
});

/** jsdom has no ResizeObserver or scrollIntoView; cmdk and Radix call them. */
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
vi.stubGlobal("ResizeObserver", NoResizeObserver);
Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });
