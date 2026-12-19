/**
 * Names the browser tab after the page, "Inbox · <brand name>" (WCAG 2.4.2,
 * CR-139), so a screen reader announces where a link led and tabs can be
 * told apart. A title that is not plain text leaves the tab as it is.
 */
import { BRAND } from "@ce/brand";
import { useEffect, type ReactNode } from "react";

export function usePageTitle(title: ReactNode): void {
  const text = typeof title === "string" ? title : null;
  useEffect(() => {
    if (text === null) return;
    document.title = `${text} · ${BRAND.name}`;
    return () => {
      document.title = BRAND.name;
    };
  }, [text]);
}
