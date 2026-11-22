/**
 * Which addresses research may read for a company (CL-SEC-06): public
 * https addresses (the offer agent's `isReadableAddress`: no credentials,
 * ports, IP addresses or private names) on the company's own site, its
 * domain or a name under it. Redirects that leave the site are not followed.
 */
import { isReadableAddress } from "../../../features/offers/page/address.ts";

const bare = (host: string) =>
  host
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");

/** The company's home page. */
export function homeOf(domain: string): URL {
  return new URL(`https://${bare(domain)}/`);
}

/** Whether `url` is a public https address on the company's site. */
export function onSite(url: URL, domain: string): boolean {
  if (!isReadableAddress(url)) return false;
  const host = bare(url.hostname);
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
