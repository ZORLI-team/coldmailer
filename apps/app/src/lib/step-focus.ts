/**
 * Moves focus to a wizard step's heading when the step changes (CR-139), so
 * a keyboard or screen reader user lands on the new question instead of on
 * a Next button that is gone. Steps that are their own components mount
 * anew, so `onMount` also focuses a step as it first shows; the wizard's
 * first step passes false and keeps the page's own focus.
 */
import { useEffect, useRef, type RefObject } from "react";

export function useStepFocus(
  step: unknown,
  onMount: boolean,
): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement | null>(null);
  const shown = useRef<{ step: unknown } | null>(null);
  useEffect(() => {
    const first = shown.current === null;
    if (!first && Object.is(shown.current?.step, step)) return;
    shown.current = { step };
    if (!first || onMount) heading.current?.focus();
  }, [step, onMount]);
  return heading;
}
