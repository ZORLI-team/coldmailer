/**
 * In-page measurements for the e2e checks: target sizes and focus rings.
 * Each function runs inside the browser through page.evaluate.
 */
import type { Page } from "playwright";

export interface Target {
  html: string;
  width: number;
  height: number;
}

/**
 * The hit area of every interactive element: its own box, grown by its
 * ::after target extender and by the label that activates it. Inline links
 * inside running text (footnote numbers, a TextLink in a sentence) are
 * exempt, as WCAG 2.5.8 allows, and so are controls hidden from everyone
 * (the file input behind its button).
 */
export function targetSizes(page: Page): Promise<Target[]> {
  return page.evaluate(() => {
    const selector = [
      "button",
      "a[href]",
      "input",
      "textarea",
      "summary",
      "[role=tab]",
      "[role=switch]",
      "[role=checkbox]",
      "[role=radio]",
    ].join(",");
    const grow = (rect: DOMRect, element: Element) => {
      let width = rect.width;
      let height = rect.height;
      const after = getComputedStyle(element, "::after");
      if (after.content !== "none" && after.position === "absolute") {
        width = Math.max(width, parseFloat(after.width) || 0);
        height = Math.max(height, parseFloat(after.height) || 0);
      }
      return { width, height };
    };
    const results: { html: string; width: number; height: number }[] = [];
    for (const element of document.querySelectorAll(selector)) {
      if (element.closest(".ce-ref, [aria-hidden=true]") || element.matches(".ce-ref")) continue;
      if (element.matches(".ce-link:not(.ce-link--standalone)") && element.closest("p")) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      let size = grow(rect, element);
      const label =
        element.closest("label") ??
        (element.id ? document.querySelector(`label[for="${element.id}"]`) : null);
      if (label) {
        const own = grow(label.getBoundingClientRect(), label);
        const labelRect = label.getBoundingClientRect();
        const union = {
          width: Math.max(rect.right, labelRect.right) - Math.min(rect.left, labelRect.left),
          height: Math.max(rect.bottom, labelRect.bottom) - Math.min(rect.top, labelRect.top),
        };
        size = {
          width: Math.max(size.width, own.width, union.width),
          height: Math.max(size.height, own.height, union.height),
        };
      }
      results.push({ html: element.outerHTML.slice(0, 120), ...size });
    }
    return results;
  });
}

export interface FocusRing {
  html: string;
  outline: string;
}

/**
 * Tabs through the page and records the focus ring each stop draws: the
 * outline of the element, of the span a visually hidden radio styles, of the
 * card a ChoiceCards radio or checkbox sits in (the card is the target), or
 * of the box a TagInput's borderless input sits in with its tags.
 */
export async function focusRings(page: Page, stops: number): Promise<FocusRing[]> {
  const rings: FocusRing[] = [];
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  for (let index = 0; index < stops; index += 1) {
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active || active === document.body) return null;
      const drawn =
        active.matches(".ce-segmented input") && active.nextElementSibling
          ? active.nextElementSibling
          : active.matches(".ce-combobox__control input")
            ? (active.closest(".ce-combobox__control") ?? active)
            : (active.closest(".ce-choice-card") ?? active);
      const style = getComputedStyle(drawn);
      return {
        html: active.outerHTML.slice(0, 120),
        outline: `${style.outlineStyle} ${style.outlineWidth}`,
      };
    });
    if (ring) rings.push(ring);
  }
  return rings;
}
