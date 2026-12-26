/**
 * The page someone asked for before signing in (AC-F015-3). BuildBase's
 * hosted page always returns to the one registered `/sign-in` address, so the
 * page is kept in this tab's sessionStorage across the round trip. Only paths
 * on this app are kept, never another site.
 */
const KEY = "ce-sign-in-redirect";
const HOME = "/";

/** A same-app path (starting with one slash), else null. */
export function safePath(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : null;
}

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export const pendingRedirect = {
  save(path: string | undefined): void {
    const safe = safePath(path);
    // None asked for: a page kept by a sign-in that was given up is not where to go.
    if (safe === null) storage()?.removeItem(KEY);
    else storage()?.setItem(KEY, safe);
  },
  /** Read without clearing: React's strict mode runs effects twice in development. */
  peek(): string {
    return safePath(storage()?.getItem(KEY)) ?? HOME;
  },
  clear(): void {
    storage()?.removeItem(KEY);
  },
};
