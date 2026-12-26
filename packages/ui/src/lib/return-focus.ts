/**
 * Focus for a dialog or sheet opened without a trigger: it returns to
 * whatever had it as the panel opened (CR-139, CR-227), so a keyboard or
 * screen reader user is not dropped at the top of the page.
 */
import { useRef } from "react";

type OnFocus = ((event: Event) => void) | undefined;

export function useReturnFocus({
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  onOpenAutoFocus: OnFocus;
  onCloseAutoFocus: OnFocus;
}) {
  // Read before focus moves into the panel.
  const opener = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: (event: Event) => {
      opener.current = document.activeElement;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      const back = opener.current;
      if (event.defaultPrevented) return;
      if (back instanceof HTMLElement && back !== document.body && back.isConnected) {
        event.preventDefault();
        back.focus();
      }
    },
  };
}
