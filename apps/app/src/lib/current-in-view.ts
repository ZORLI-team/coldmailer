/**
 * Keeps the open row of a list in sight (CR-237): when the next item opens by
 * itself, the list beside it scrolls just far enough to show where that is.
 */
import { useEffect, type RefObject } from "react";

export function useCurrentInView(list: RefObject<HTMLElement | null>, open: string | undefined) {
  useEffect(() => {
    const row = list.current?.querySelector("[aria-current]");
    // jsdom has no scrollIntoView.
    if (row && typeof row.scrollIntoView === "function") row.scrollIntoView({ block: "nearest" });
  }, [list, open]);
}
