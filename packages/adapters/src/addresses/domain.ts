/**
 * How a company's domain is written everywhere (imports, dedupe,
 * contact finding): the host of whatever was given (a bare domain, a URL, or
 * `www.` plus a domain), lower case, without a trailing dot or a leading
 * `www.`. Only public DNS names count: at least two labels, letters, digits
 * and hyphens (or punycode), no IP address, no `localhost` and none of the
 * names reserved for local networks.
 */

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const TOP_LEVEL = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
/** The longest DNS name (RFC 1035). */
const DNS_NAME_LENGTH = 253;
const LOCAL_SUFFIXES: readonly string[] = ["localhost", "local", "internal", "lan", "home.arpa"];

function hostOf(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (text === "" || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username !== "" || url.password !== "") return null;
    return url.hostname;
  } catch {
    return null;
  }
}

/** The company domain written in `input`, or null when it names none. */
export function normalizeDomain(input: string): string | null {
  let host = hostOf(input);
  if (host === null) return null;
  host = host.replace(/\.$/, "");
  if (host.startsWith("www.")) host = host.slice("www.".length);
  if (host.length > DNS_NAME_LENGTH) return null;
  const labels = host.split(".");
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return null;
  if (!TOP_LEVEL.test(labels.at(-1) ?? "")) return null;
  if (LOCAL_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) return null;
  return host;
}
