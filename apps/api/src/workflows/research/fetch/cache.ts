/**
 * The R2 page cache (AC-F037-1, docs/ARCHITECTURE.md Data): each page read
 * is stored as `pages/<domain>/<hash>.html`, the hash being the SHA-256 of
 * its address, with the address, the time it was fetched, how it was read
 * and the SHA-256 of the stored HTML as metadata. A stored page younger than
 * PAGE_CACHE_DAYS is used instead of reading the site again. Pages are
 * public and shared by every workspace of the instance; they hold the
 * page's HTML as it was read, never anything of ours.
 */
import { PAGE_CACHE_DAYS, R2_DELETE_KEYS_MAX } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";

const HEX = 16;
const HEX_WIDTH = 2;

export type ReadVia = "fetch" | "browser";

export interface StoredPage {
  readonly url: string;
  readonly html: string;
  /** SHA-256 (hex) of `html`. */
  readonly hash: string;
  readonly fetchedAt: number;
  readonly via: ReadVia;
}

/** SHA-256 of `text`, in lower-case hex. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(HEX).padStart(HEX_WIDTH, "0"))
    .join("");
}

/** The R2 key of the page at `url`: `pages/<domain>/<hash>.html`. */
export async function pageKey(url: string): Promise<string> {
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  return `pages/${host}/${await sha256Hex(url)}.html`;
}

/**
 * Deletes every stored page of `domain` (`pages/<domain>/`), as data rights
 * ask when a person is deleted (CR-072); answers how many were deleted.
 */
export async function forgetPages(bucket: R2Bucket, domain: string): Promise<number> {
  const prefix = `pages/${domain.toLowerCase().replace(/^www\./, "")}/`;
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({
      prefix,
      limit: R2_DELETE_KEYS_MAX,
      ...(cursor === undefined ? {} : { cursor }),
    });
    const keys = listed.objects.map((object) => object.key);
    if (keys.length > 0) await bucket.delete(keys);
    deleted += keys.length;
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor !== undefined);
  return deleted;
}

export interface PageCache {
  /** The stored page at `url` while it is younger than PAGE_CACHE_DAYS, else null. */
  fresh(url: string): Promise<StoredPage | null>;
  /** The stored page at `url`, however old, or null. */
  stored(url: string): Promise<StoredPage | null>;
  /** Stores the page asked for at `url`, read at `finalUrl` (after redirects). */
  put(url: string, html: string, via: ReadVia, finalUrl?: string): Promise<StoredPage>;
}

/** The pages already stored, for one who only reads them. */
export function storedPages(bucket: Pick<R2Bucket, "get">): Pick<PageCache, "stored"> {
  return Object.freeze({
    async stored(url: string): Promise<StoredPage | null> {
      const object = await bucket.get(await pageKey(url));
      if (object === null) return null;
      const meta = object.customMetadata ?? {};
      const fetchedAt = Number(meta["fetchedAt"]);
      const hash = meta["hash"];
      if (!Number.isFinite(fetchedAt) || hash === undefined) return null;
      return {
        url: meta["url"] ?? url,
        html: await object.text(),
        hash,
        fetchedAt,
        via: meta["via"] === "browser" ? "browser" : "fetch",
      };
    },
  });
}

export function r2PageCache(bucket: R2Bucket, now: () => number): PageCache {
  const { stored } = storedPages(bucket);
  return Object.freeze({
    stored,
    async fresh(url: string) {
      const page = await stored(url);
      if (page === null || now() - page.fetchedAt >= PAGE_CACHE_DAYS * MS_PER_DAY) return null;
      return page;
    },
    async put(url: string, html: string, via: ReadVia, finalUrl: string = url) {
      const page: StoredPage = {
        url: finalUrl,
        html,
        hash: await sha256Hex(html),
        fetchedAt: now(),
        via,
      };
      await bucket.put(await pageKey(url), html, {
        httpMetadata: { contentType: "text/html; charset=utf-8" },
        customMetadata: {
          url: finalUrl,
          fetchedAt: String(page.fetchedAt),
          hash: page.hash,
          via,
        },
      });
      return page;
    },
  });
}
