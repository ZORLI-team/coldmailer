/**
 * After a deploy the files an open tab still names are gone, so the next
 * screen it opens fails to load (CR-225). Vite says so with
 * `vite:preloadError`; the page then reloads by itself, which brings the new
 * build. Once per build in a tab: a build whose file still fails to load
 * after that shows the error page, whose button reloads.
 */
const KEY = "ce-reloaded-build";

export function reloadOnce(build: string, reload: () => void): boolean {
  try {
    if (window.sessionStorage.getItem(KEY) === build) return false;
    window.sessionStorage.setItem(KEY, build);
  } catch {
    // Without storage there is no telling a loop, so the error page does it.
    return false;
  }
  reload();
  return true;
}

export function reloadOnMissingFiles(build: string): void {
  window.addEventListener("vite:preloadError", () => {
    reloadOnce(build, () => {
      window.location.reload();
    });
  });
}
