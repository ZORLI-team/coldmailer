/**
 * Whether this tab is working through the setup steps (CR-151). Home's step
 * buttons and the website start turn it on; then each step's screen shows
 * which step it is and what comes next, instead of leaving the person to
 * find Home again. Only this flag is kept, for the tab: sessionStorage
 * survives the round trip to Google's sign-in page. What is done is always
 * read from the server.
 */
import { useSyncExternalStore } from "react";

const KEY = "ce-setup-path";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

function set(on: boolean): void {
  try {
    if (on) window.sessionStorage.setItem(KEY, "1");
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage is refused: the steps still work from Home.
  }
  for (const listener of listeners) listener();
}

export const setupPathMode = {
  start: (): void => {
    set(true);
  },
  stop: (): void => {
    set(false);
  },
};

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSetupPathMode(): boolean {
  return useSyncExternalStore(subscribe, read);
}
