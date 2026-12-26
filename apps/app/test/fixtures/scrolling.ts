/** The browser telling a list that its end came into sight, which jsdom never does (CR-237). */
import { vi } from "vitest";

export function installScrolling(): { reachEnd: () => void } {
  const watching = new Map<Element, IntersectionObserverCallback>();
  class Observer {
    private readonly seen = new Set<Element>();
    constructor(private readonly callback: IntersectionObserverCallback) {}
    observe(element: Element) {
      this.seen.add(element);
      watching.set(element, this.callback);
    }
    disconnect() {
      for (const element of this.seen) watching.delete(element);
    }
  }
  vi.stubGlobal("IntersectionObserver", Observer);
  return {
    reachEnd: () => {
      for (const [target, callback] of [...watching])
        callback(
          [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
          undefined as unknown as IntersectionObserver,
        );
    },
  };
}
