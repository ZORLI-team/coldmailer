/**
 * The site's pages the browser checks and screenshots visit, one of each kind.
 * `fullPage` false keeps a long guide's screenshot to its first screen.
 */
export const SITE_PAGES = [
  { name: "home", path: "/", fullPage: true },
  { name: "docs", path: "/docs/", fullPage: true },
  { name: "guide", path: "/docs/self-hosting/", fullPage: false },
  { name: "changelog", path: "/changelog/", fullPage: true },
  { name: "not-found", path: "/no-such-page/", fullPage: true },
] as const;
