/**
 * Which addresses research may read for a company (CL-SEC-06): public
 * https addresses (the offer agent's `isReadableAddress`: no credentials,
 * ports, IP addresses or private names) on the company's own site, its
 * domain or a name under it. Redirects that leave the site are not followed.
 */
import { isSharedSite } from "@ce/adapters/addresses";
import { isReadableAddress } from "../../../features/offers/page/address.ts";

const bare = (host: string) =>
  (isSharedSite(host) ? host : host.toLowerCase()).replace(/\.$/, "").replace(/^www\./, "");

/** The company's home page, or its own page on a shared site (CR-258). */
export function homeOf(domain: string): URL {
  if (isSharedSite(domain)) return new URL(`https://${bare(domain)}`);
  return new URL(`https://${bare(domain)}/`);
}

/** Whether `url` is a public https address on the company's site. */
export function onSite(url: URL, domain: string): boolean {
  if (!isReadableAddress(url)) return false;
  const host = bare(url.hostname);
  // On a shared site only the page and those under it are theirs, not everyone else's.
  if (isSharedSite(domain)) {
    const own = homeOf(domain);
    const [path, theirs] = [url.pathname, own.pathname].map((each) => each.toLowerCase());
    return (
      host === own.hostname && (path === theirs || path?.startsWith(`${theirs ?? ""}/`) === true)
    );
  }
  const site = bare(domain);
  return host === site || host.endsWith(`.${site}`);
}

/** The path and query robots.txt rules are matched against. */
export function robotsPath(url: URL): string {
  return `${url.pathname}${url.search}`;
}

/** The address with no fragment, as research keys and compares pages. */
export function pageAddress(url: URL): string {
  const copy = new URL(url.href);
  copy.hash = "";
  return copy.href;
}
