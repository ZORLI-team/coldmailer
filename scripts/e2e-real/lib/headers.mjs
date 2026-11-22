// @ts-check
/**
 * Just enough of RFC 5322 for the round trip: the header block of a raw
 * message (unfolded, names in lower case), the Message-ID lists of
 * In-Reply-To and References, and what a DKIM signature covers. Gmail's raw
 * format is base64url.
 */

/**
 * @param {string} raw
 * @returns {Map<string, string[]>} Each header name (lower case) and its values, in order.
 */
export function headerMap(raw) {
  const end = raw.search(/\r?\n\r?\n/);
  const block = end < 0 ? raw : raw.slice(0, end);
  /** @type {Map<string, string[]>} */
  const headers = new Map();
  for (const line of block.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    headers.set(name, [...(headers.get(name) ?? []), line.slice(colon + 1).trim()]);
  }
  return headers;
}

/**
 * @param {Map<string, string[]>} headers
 * @param {string} name
 */
export function first(headers, name) {
  return headers.get(name.toLowerCase())?.[0] ?? "";
}

/** @param {string} text Message-IDs as In-Reply-To and References carry them. */
export function messageIds(text) {
  return text.match(/<[^<>\s]+>/g) ?? [];
}

/** @param {string} text A From or To header: the address in it, lower case. */
export function addressOf(text) {
  const angled = /<([^<>\s]+@[^<>\s]+)>/.exec(text)?.[1];
  return (angled ?? text.trim()).toLowerCase();
}

/**
 * The header names a DKIM-Signature's `h=` tag signs, lower case.
 * @param {string} signature
 */
export function dkimSignedHeaders(signature) {
  const tag = /(?:^|;)\s*h=([^;]*)/.exec(signature)?.[1] ?? "";
  return tag
    .split(":")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
}

/** @param {string} text */
export function decodeBase64Url(text) {
  return Buffer.from(text, "base64url").toString("utf8");
}

/** @param {string} text */
export function encodeBase64Url(text) {
  return Buffer.from(text, "utf8").toString("base64url");
}
