/**
 * Which product addresses the offer agent may read (CL-SEC-04, CL-SEC-06):
 * the workspace's own public site over https, named by a domain. Addresses
 * with credentials, a port, an IP address, `localhost` or a name with no
 * dot, and names reserved for private networks are refused before anything
 * is fetched, and so is each redirect that leads to one.
 */

const PRIVATE_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".corp",
  ".intranet",
  ".private",
  ".test",
  ".invalid",
];
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const LETTER = /[a-z]/;

/** Whether `url` is an address the agent may read. */
export function isReadableAddress(url: URL): boolean {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return false;
  if (url.port !== "" && url.port !== "443") return false;
  if (host.startsWith("[") || IPV4.test(host) || !host.includes(".")) return false;
  const tld = host.slice(host.lastIndexOf(".") + 1);
  if (!LETTER.test(tld)) return false;
  return !PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}
