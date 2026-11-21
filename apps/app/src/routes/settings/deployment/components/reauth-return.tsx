/**
 * A deployment change that needs a recent sign-in (saving BuildBase's
 * details, the webhook secret or the agent client) is refused with
 * `auth.recent_sign_in_required`, and the app sends the person through
 * BuildBase's sign-in again (`components/app/reauth.tsx`), back to this
 * page. As the setup wizard does (T-091, CR-117), the screen says why
 * before it leaves, keeps the section in this tab's sessionStorage, and on
 * the way back shows that same section with a note to press the button
 * again.
 */
import { Notice, toast } from "@ce/ui";
import { useEffect, useRef, useState } from "react";
import { onReauth } from "../../../../lib/reauth.ts";
import { dt } from "./messages.ts";

const KEY = "ce-deployment-reauth-section";
const SECTION = "[data-section]";

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** The section the screen left for a fresh sign-in, once: read and forgotten. */
function takeSection(): string | null {
  const store = storage();
  const value = store?.getItem(KEY) ?? null;
  store?.removeItem(KEY);
  return value;
}

function sectionOf(target: EventTarget | null): string | null {
  return target instanceof Element
    ? (target.closest(SECTION)?.getAttribute("data-section") ?? null)
    : null;
}

/**
 * Remembers the section of the last change a person made; on a
 * recent-sign-in refusal says why the page leaves and keeps that section.
 * Answers the section the page came back to, if any.
 */
export function useReauthReturn(): string | null {
  const [back] = useState(takeSection);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const note = (event: Event) => {
      last.current = sectionOf(event.target) ?? last.current;
    };
    document.addEventListener("click", note, true);
    document.addEventListener("submit", note, true);
    const stop = onReauth(() => {
      if (last.current !== null) storage()?.setItem(KEY, last.current);
      toast(dt("reauth.leaving"));
    });
    return () => {
      document.removeEventListener("click", note, true);
      document.removeEventListener("submit", note, true);
      stop();
    };
  }, []);
  return back;
}

/** Shown in the section the page came back to after the fresh sign-in, brought into view. */
export function ReauthNotice() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div ref={ref}>
      <Notice title={dt("reauth.title")}>{dt("reauth.text")}</Notice>
    </div>
  );
}
