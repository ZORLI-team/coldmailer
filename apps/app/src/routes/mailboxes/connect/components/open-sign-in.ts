/** Sends the browser to the provider's sign-in page (a full page change, not a route). */
export function openSignIn(url: string): void {
  window.location.assign(url);
}
