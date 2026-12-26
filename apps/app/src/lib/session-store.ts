/** This tab's sessionStorage, or null where the browser refuses it (private windows, blocked cookies). */
export function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
