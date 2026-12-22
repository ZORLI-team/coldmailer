/**
 * Lands a link's `#id` on a section that is drawn only once its data has
 * answered (CR-150). The router scrolls to a hash as the page opens, when
 * such a section is not there yet, so the person stayed at the top of a long
 * page. Scrolls to the section once and moves focus to it, for a keyboard
 * or a screen reader; a page opened without the hash is left alone.
 */
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

export function useArriveAt(id: string, ready: boolean): void {
  const hash = useRouterState({ select: (state) => state.location.hash });
  const arrived = useRef(false);
  useEffect(() => {
    if (!ready || arrived.current || hash !== id) return;
    arrived.current = true;
    const section = document.getElementById(id);
    if (section === null) return;
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    // jsdom has no scrollIntoView.
    if (typeof section.scrollIntoView === "function") section.scrollIntoView({ block: "start" });
  }, [hash, id, ready]);
}
