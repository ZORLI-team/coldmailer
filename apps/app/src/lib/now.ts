/**
 * The time now, kept fresh on the screen (CR-238): one timer for the whole
 * app, so "5 minutes ago" goes on counting while a page stays open. It stops
 * when nothing on the screen needs it.
 */
import { MS_PER_MINUTE } from "@ce/core/time";
import { useSyncExternalStore } from "react";

let now = Date.now();
let timer: number | undefined;
const listeners = new Set<() => void>();

function tick() {
  now = Date.now();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  timer ??= window.setInterval(tick, MS_PER_MINUTE);
  // A tab that slept is right again as soon as it is looked at.
  if (listeners.size === 1) document.addEventListener("visibilitychange", tick);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.clearInterval(timer);
    timer = undefined;
    document.removeEventListener("visibilitychange", tick);
  };
}

/** With nothing listening yet the time may be old, so the first reader sets it. */
function read() {
  if (listeners.size === 0 && Math.abs(Date.now() - now) >= MS_PER_MINUTE) now = Date.now();
  return now;
}

export const useNow = (): number => useSyncExternalStore(subscribe, read);
